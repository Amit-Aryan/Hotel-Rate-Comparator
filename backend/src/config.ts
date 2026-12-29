export const config = {
  temporalAddress: process.env.TEMPORAL_ADDRESS ?? 'localhost:7233',
  temporalNamespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
  apiPort: Number(process.env.API_PORT ?? 3001),
  supplierPort: Number(process.env.SUPPLIER_PORT ?? 4000),
  supplierBaseUrl: process.env.SUPPLIER_BASE_URL ?? 'http://localhost:4000',
};
