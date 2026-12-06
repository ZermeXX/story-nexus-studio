import {projectPayload} from '../../utils/projectPayload';
/** V10 and V11 share payload schema 1; reject unknown versions without mutation. */
export function migrateRecoveryPayload(input:unknown){return projectPayload(input);}
