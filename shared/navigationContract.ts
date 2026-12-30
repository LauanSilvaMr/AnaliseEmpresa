/** Canonical navigation lives in the pure registry shared by the shell and React host. */
import {DASHBOARDS,GROUPS} from '../frontend/src/shell/dashboard-registry.js';
export const INSTITUTIONAL_SIDEBAR_ROUTES=DASHBOARDS;
export const INSTITUTIONAL_SIDEBAR_GROUPS=GROUPS;
export type AdtisViewId=typeof DASHBOARDS[number]['id'];
/** Legacy grouped tabs have no operational representation in the modular application. */
export const ANALYTICS_HORIZONTAL_TABS=[];
