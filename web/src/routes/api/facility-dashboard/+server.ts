import {query} from '#lib/server/care/http.ts';
import {authorize} from '#lib/server/care/access.ts';
import {requirePermission} from '#lib/server/care/permissions.ts';
import {facilityDashboard} from '#lib/server/pc/dashboard.ts';
export const GET=query(event=>{
  requirePermission(authorize(event).staff.id,'care.read');
  return facilityDashboard(event.url.searchParams);
});
