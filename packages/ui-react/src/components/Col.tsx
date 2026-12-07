import '@editora/ui-core/col';

// Own bindings, not `export … from './server/…'`: a file that only re-exports lets Rollup skip it and copy its
// top-level imports into every importer, so the package root used to register this element for everyone.
import { Col as ServerCol } from './server/Col';
export type * from './server/Col';
export const Col = ServerCol;
export default ServerCol;
