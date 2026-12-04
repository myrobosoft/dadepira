import { Engine } from './engine';
import { createSqlJsDriver } from './sqljsDriver';

/** One shared in-memory SQL database for the whole app. */
export const engine = new Engine(createSqlJsDriver);
