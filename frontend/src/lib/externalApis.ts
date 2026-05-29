export interface VINData {
  vin: string;
  vehicleModel: string;
  manufacturingDate: string;
  dealerCode: string;
  region: string;
  country: string;
  status: 'active' | 'sold' | 'scrapped';
}

export interface PartAvailability {
  partNumber: string;
  description: string;
  availableQty: number;
  warehouseLocation: string;
  leadTime: number;
  price: number;
}

export interface DealerInfo {
  dealerCode: string;
  dealerName: string;
  address: string;
  region: string;
  country: string;
  contactEmail: string;
  contactPhone: string;
}

const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const falconApi = {
  async fetchVINsByFieldFix(wscCode: string): Promise<VINData[]> {
    await delay(500);

    const sampleVINs: VINData[] = Array.from({ length: 10 }, (_, i) => ({
      vin: `WDB${wscCode.replace('-', '')}${String(i + 1).padStart(6, '0')}`,
      vehicleModel: ['LDT', 'MDT', 'HDT', 'LDB', 'MDB', 'HDB'][Math.floor(Math.random() * 6)],
      manufacturingDate: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000 * 3).toISOString().split('T')[0],
      dealerCode: `DLR${String(Math.floor(Math.random() * 1000)).padStart(4, '0')}`,
      region: ['NAFTA', 'NZ', 'Malaysia', 'Taiwan', 'Turkey'][Math.floor(Math.random() * 5)],
      country: ['USA', 'Canada', 'New Zealand', 'Malaysia', 'Taiwan', 'Turkey'][Math.floor(Math.random() * 6)],
      status: 'active' as const,
    }));

    return sampleVINs;
  },

  async getVINDetails(vin: string): Promise<VINData | null> {
    await delay(300);

    return {
      vin,
      vehicleModel: 'MDT',
      manufacturingDate: '2023-06-15',
      dealerCode: 'DLR0042',
      region: 'NAFTA',
      country: 'USA',
      status: 'active',
    };
  },

  async searchVINs(query: string): Promise<VINData[]> {
    await delay(400);

    return Array.from({ length: 5 }, (_, i) => ({
      vin: `WDB${query}${String(i + 1).padStart(6, '0')}`,
      vehicleModel: 'HDT',
      manufacturingDate: '2023-08-20',
      dealerCode: 'DLR0100',
      region: 'NAFTA',
      country: 'Canada',
      status: 'active' as const,
    }));
  },
};

export const d2sApi = {
  async checkPartAvailability(partNumbers: string[]): Promise<PartAvailability[]> {
    await delay(600);

    return partNumbers.map(partNumber => ({
      partNumber,
      description: `Part ${partNumber} - Component Assembly`,
      availableQty: Math.floor(Math.random() * 1000) + 50,
      warehouseLocation: ['EU-Central', 'APAC-Main', 'NA-East', 'NA-West'][Math.floor(Math.random() * 4)],
      leadTime: Math.floor(Math.random() * 14) + 1,
      price: Math.round((Math.random() * 500 + 50) * 100) / 100,
    }));
  },

  async createPartsOrder(fieldFixId: string, parts: { partNumber: string; quantity: number }[]): Promise<{ orderId: string; status: string }> {
    await delay(800);

    return {
      orderId: `ORD-${Date.now().toString(36).toUpperCase()}`,
      status: 'submitted',
    };
  },

  async getOrderStatus(orderId: string): Promise<{ orderId: string; status: string; estimatedDelivery: string }> {
    await delay(300);

    const statuses = ['processing', 'shipped', 'in_transit', 'delivered'];
    return {
      orderId,
      status: statuses[Math.floor(Math.random() * statuses.length)],
      estimatedDelivery: new Date(Date.now() + Math.random() * 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    };
  },
};

export const forceApi = {
  async getDealerInfo(dealerCode: string): Promise<DealerInfo | null> {
    await delay(400);

    return {
      dealerCode,
      dealerName: `Dealer ${dealerCode}`,
      address: '123 Main Street, Industrial Zone',
      region: 'NAFTA',
      country: 'USA',
      contactEmail: `contact@dealer${dealerCode.toLowerCase()}.com`,
      contactPhone: '+1-555-0100',
    };
  },

  async getDealersByRegion(regionCode: string): Promise<DealerInfo[]> {
    await delay(500);

    return Array.from({ length: 8 }, (_, i) => ({
      dealerCode: `DLR${regionCode}${String(i + 1).padStart(3, '0')}`,
      dealerName: `${regionCode} Dealer ${i + 1}`,
      address: `${100 + i} Commerce Blvd`,
      region: regionCode,
      country: regionCode === 'C10' ? 'USA' : 'Various',
      contactEmail: `dealer${i + 1}@region${regionCode.toLowerCase()}.com`,
      contactPhone: `+1-555-${String(100 + i).padStart(4, '0')}`,
    }));
  },

  async submitClaim(fieldFixId: string, vinList: string[], claimData: Record<string, unknown>): Promise<{ claimId: string; status: string }> {
    await delay(700);

    return {
      claimId: `CLM-${Date.now().toString(36).toUpperCase()}`,
      status: 'submitted',
    };
  },
};

export const ascentApi = {
  async getServiceHistory(vin: string): Promise<{ serviceDate: string; serviceType: string; dealerCode: string; description: string }[]> {
    await delay(500);

    return Array.from({ length: 3 }, (_, i) => ({
      serviceDate: new Date(Date.now() - (i + 1) * 90 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      serviceType: ['Maintenance', 'Repair', 'Recall', 'Campaign'][Math.floor(Math.random() * 4)],
      dealerCode: 'DLR0042',
      description: `Service record ${i + 1} for vehicle`,
    }));
  },

  async recordServiceCompletion(fieldFixId: string, vin: string, completionData: Record<string, unknown>): Promise<{ success: boolean; recordId: string }> {
    await delay(600);

    return {
      success: true,
      recordId: `SVC-${Date.now().toString(36).toUpperCase()}`,
    };
  },

  async getFieldFixCompletionStats(fieldFixId: string): Promise<{ total: number; completed: number; inProgress: number; pending: number }> {
    await delay(400);

    const total = Math.floor(Math.random() * 500) + 100;
    const completed = Math.floor(total * Math.random() * 0.8);
    const inProgress = Math.floor((total - completed) * 0.3);

    return {
      total,
      completed,
      inProgress,
      pending: total - completed - inProgress,
    };
  },
};

export const externalApis = {
  falcon: falconApi,
  d2s: d2sApi,
  force: forceApi,
  ascent: ascentApi,
};
