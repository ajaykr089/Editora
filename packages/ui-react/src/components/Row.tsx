import '@editora/ui-core/row';

// Own bindings, not `export … from './server/…'`: a file that only re-exports lets Rollup skip it and copy its
// top-level imports into every importer, so the package root used to register this element for everyone.
import { Row as ServerRow } from './server/Row';
export type * from './server/Row';
export const Row = ServerRow;
export default ServerRow;
