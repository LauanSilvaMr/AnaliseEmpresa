/** Redirect compatibility for old links. Administrative submenus have been retired. */
import { dashboardHash, resolveDashboardRoute } from '../shell/dashboard-registry.js';
export function adminDestination(search=''){
 const route=resolveDashboardRoute('/pages/administracao-avancada.html'+(search&&!search.startsWith('?')?'?':'')+search);
 return route?'/'+dashboardHash(route.id,route):'/';
}
