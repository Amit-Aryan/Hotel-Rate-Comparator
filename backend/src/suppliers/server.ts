import { config } from '../config.js';
import { createSupplierApp } from './app.js';

createSupplierApp().listen(config.supplierPort, (err) => {
  if (err) throw err;
  console.log(`Mock suppliers listening on http://localhost:${config.supplierPort}`);
});
