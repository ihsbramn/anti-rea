import { flagTechnique } from './flag.js';

/** Enables the sample's tracer detection (reports, never evades). */
export const antiDebug = flagTechnique('anti-debug', 'ANTIREA_ANTIDEBUG');
