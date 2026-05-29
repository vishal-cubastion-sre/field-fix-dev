import { loadFieldFixTemplateBuffer } from '../services/fieldFixTemplateLoader.js';
import { resolveTemplateDownloadConfig } from '../services/documentGeneration/templateRegistry.js';

export class DocumentController {
  static async downloadTemplate(req, res, next) {
    try {
      const { templateName } = req.params;
      const resolved = resolveTemplateDownloadConfig(templateName);
      if (!resolved) {
        return res.status(404).json({ error: 'Template not found' });
      }

      const { filename, contentType } = resolved;
      const buffer = await loadFieldFixTemplateBuffer(filename);

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (error) {
      if (error.code === 'TEMPLATE_NOT_FOUND') {
        return res.status(404).json({ error: error.message });
      }
      next(error);
    }
  }
}
