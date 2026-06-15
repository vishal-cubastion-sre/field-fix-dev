import { XMLParser, XMLBuilder } from 'fast-xml-parser';

/**
 * The VINList/VINFile PDF references XSDs, but none are available in this repo.
 * We therefore implement strict required-field validation based on the PDF tables:
 * - ApplicationArea/Sender: Task, LogicalId, ReferenceId
 * - ApplicationArea: InterfaceNumber, CreationDateTime
 * - DataArea/*Request: Wsccode (+ VIN for VinList)
 *
 * We keep namespaces off and treat tag casing as significant per PDF field names.
 */

export const INTERFACE_NUMBERS = {
  vinList: 'FALCON-FFP-VinList',
  vinFile: 'FALCON-FFP-VinFile',
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
  removeNSPrefix: true, // tolerate namespaces in real payloads
});

const builder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  format: true,
  suppressEmptyNode: true,
});

function asNonEmptyString(v) {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function firstObjValue(root, key) {
  if (!root || typeof root !== 'object') return null;
  if (root[key] != null) return root[key];
  // try common variants
  const alt = Object.keys(root).find((k) => k.toLowerCase() === String(key).toLowerCase());
  return alt ? root[alt] : null;
}

function getPath(root, path) {
  const parts = path.split('/').filter(Boolean);
  let cur = root;
  for (const p of parts) {
    cur = firstObjValue(cur, p);
    if (cur == null) return null;
  }
  return cur;
}

function normalizeVinListField(vinField) {
  if (vinField == null) return [];
  // could be array already, or a single string, or { VIN: [...] } depending on XML structure
  if (Array.isArray(vinField)) return vinField.map((x) => String(x).trim()).filter(Boolean);
  if (typeof vinField === 'string' || typeof vinField === 'number') return [String(vinField).trim()].filter(Boolean);
  if (typeof vinField === 'object') {
    const inner = vinField.VIN ?? vinField.vin ?? vinField.Vins ?? vinField.VINS;
    return normalizeVinListField(inner);
  }
  return [];
}

function unwrapSingleRoot(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const keys = Object.keys(obj);
  if (keys.length !== 1) return obj;
  const v = obj[keys[0]];
  return v && typeof v === 'object' ? v : obj;
}

export function parseXmlOrThrow(xmlText) {
  const raw = asNonEmptyString(xmlText);
  if (!raw) {
    const e = new Error('Empty XML payload');
    e.code = 'PARSE_ERROR';
    throw e;
  }
  try {
    const obj = parser.parse(raw);
    if (!obj || typeof obj !== 'object') {
      const e = new Error('Invalid XML payload');
      e.code = 'PARSE_ERROR';
      throw e;
    }
    return obj;
  } catch {
    const e = new Error('Invalid XML payload');
    e.code = 'PARSE_ERROR';
    throw e;
  }
}

/** Contract validation messages safe to return to FALCON mock clients. */
const FALCON_CLIENT_VALIDATION_MESSAGES = new Set([
  'Task cannot be null.',
  'LogicalId cannot be null.',
  'ReferenceId cannot be null.',
  'InterfaceNumber cannot be null.',
  'CreationDateTime cannot be null.',
  'Wsccode cannot be null.',
  'VIN cannot be null.',
  'Empty XML payload',
  'Invalid XML payload',
]);

/**
 * Map an internal error to a client-safe code + message (no stack/parser leaks).
 * @param {Error & { code?: string }} err
 * @returns {{ code: string, message: string }}
 */
export function toSafeFalconClientError(err) {
  const code = err?.code === 'VALIDATION_ERROR' || err?.code === 'PARSE_ERROR' ? err.code : 'ERROR';
  if (code === 'VALIDATION_ERROR') {
    const msg = typeof err?.message === 'string' ? err.message.trim() : '';
    if (FALCON_CLIENT_VALIDATION_MESSAGES.has(msg)) {
      return { code, message: msg };
    }
    return { code, message: 'Request validation failed.' };
  }
  if (code === 'PARSE_ERROR') {
    return { code, message: 'Invalid XML payload.' };
  }
  return { code: 'ERROR', message: 'Request failed.' };
}

function requireField(label, value, errorMessage) {
  const v = asNonEmptyString(value);
  if (!v) {
    const e = new Error(errorMessage || `${label} cannot be null.`);
    e.code = 'VALIDATION_ERROR';
    e.field = label;
    throw e;
  }
  return v;
}

export function parseVinListRequest(xmlObj) {
  // root element name not guaranteed by PDF text; try to locate DataArea/VinListRequest anywhere.
  const root = unwrapSingleRoot(xmlObj);
  const appArea = getPath(root, 'ApplicationArea') || getPath(root, 'Envelope/ApplicationArea');
  const sender = getPath(root, 'ApplicationArea/Sender') || getPath(root, 'Envelope/ApplicationArea/Sender');
  const dataArea = getPath(root, 'DataArea') || getPath(root, 'Envelope/DataArea');
  const req = getPath(root, 'DataArea/VinListRequest') || getPath(root, 'Envelope/DataArea/VinListRequest');

  const task = requireField('Task', getPath(sender, 'Task'), 'Task cannot be null.');
  const logicalId = requireField('LogicalId', getPath(sender, 'LogicalId'), 'LogicalId cannot be null.');
  const referenceId = requireField('ReferenceId', getPath(sender, 'ReferenceId'), 'ReferenceId cannot be null.');
  const interfaceNumber = requireField(
    'InterfaceNumber',
    getPath(appArea, 'InterfaceNumber'),
    'InterfaceNumber cannot be null.'
  );
  const creationDateTime = requireField(
    'CreationDateTime',
    getPath(appArea, 'CreationDateTime'),
    'CreationDateTime cannot be null.'
  );
  const wsccode = requireField('Wsccode', getPath(req, 'Wsccode'), 'Wsccode cannot be null.');

  const vins = normalizeVinListField(getPath(req, 'VIN'));
  if (vins.length === 0) {
    const e = new Error('VIN cannot be null.');
    e.code = 'VALIDATION_ERROR';
    e.field = 'VIN';
    throw e;
  }

  return {
    header: { task, logicalId, referenceId, interfaceNumber, creationDateTime },
    wsccode,
    vins,
    _raw: { appArea, sender, dataArea },
  };
}

export function parseVinFileRequest(xmlObj) {
  const root = unwrapSingleRoot(xmlObj);
  const appArea = getPath(root, 'ApplicationArea') || getPath(root, 'Envelope/ApplicationArea');
  const sender = getPath(root, 'ApplicationArea/Sender') || getPath(root, 'Envelope/ApplicationArea/Sender');
  const req = getPath(root, 'DataArea/VinFileRequest') || getPath(root, 'Envelope/DataArea/VinFileRequest');

  const task = requireField('Task', getPath(sender, 'Task'), 'Task cannot be null.');
  const logicalId = requireField('LogicalId', getPath(sender, 'LogicalId'), 'LogicalId cannot be null.');
  const referenceId = requireField('ReferenceId', getPath(sender, 'ReferenceId'), 'ReferenceId cannot be null.');
  const interfaceNumber = requireField(
    'InterfaceNumber',
    getPath(appArea, 'InterfaceNumber'),
    'InterfaceNumber cannot be null.'
  );
  const creationDateTime = requireField(
    'CreationDateTime',
    getPath(appArea, 'CreationDateTime'),
    'CreationDateTime cannot be null.'
  );
  const wsccode = requireField('Wsccode', getPath(req, 'Wsccode'), 'Wsccode cannot be null.');

  return {
    header: { task, logicalId, referenceId, interfaceNumber, creationDateTime },
    wsccode,
  };
}

export function buildErrorXml({ interfaceNumber, referenceId, message, code }) {
  // The PDF doesn’t define an error schema; provide a minimal, deterministic technical error XML.
  const payload = {
    ErrorResponse: {
      ApplicationArea: {
        InterfaceNumber: interfaceNumber || '',
        CreationDateTime: new Date().toISOString(),
        Sender: {
          ReferenceId: referenceId || '',
        },
      },
      DataArea: {
        Error: {
          Code: code || 'ERROR',
          Message: message || 'Request failed',
        },
      },
    },
  };
  return builder.build(payload);
}

export function buildVinListResponseXml({ header, wsccode, matchedVins }) {
  const payload = {
    VinListResponse: {
      ApplicationArea: {
        InterfaceNumber: header?.interfaceNumber || INTERFACE_NUMBERS.vinList,
        CreationDateTime: new Date().toISOString(),
        Sender: {
          Task: header?.task || 'FALCON',
          LogicalId: header?.logicalId || 'FFP',
          ReferenceId: header?.referenceId || '',
        },
      },
      DataArea: {
        VinListResponse: {
          Wsccode: wsccode,
          VIN: (matchedVins || []).map((v) => String(v).trim()),
        },
      },
    },
  };
  return builder.build(payload);
}

export function buildVinFileResponseXml({ header, wsccode, filePath, fileName }) {
  const payload = {
    VinFileResponse: {
      ApplicationArea: {
        InterfaceNumber: header?.interfaceNumber || INTERFACE_NUMBERS.vinFile,
        CreationDateTime: new Date().toISOString(),
        Sender: {
          Task: header?.task || 'FALCON',
          LogicalId: header?.logicalId || 'FFP',
          ReferenceId: header?.referenceId || '',
        },
      },
      DataArea: {
        VinFileResponse: {
          Wsccode: wsccode,
          FilePath: filePath || '/falcon/grp10/FFP/VinList/',
          FileName: fileName || `${wsccode}.csv`,
        },
      },
    },
  };
  return builder.build(payload);
}

