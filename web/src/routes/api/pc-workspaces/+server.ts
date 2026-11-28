import {query} from '#lib/server/care/http.ts';
import {authorize} from '#lib/server/care/access.ts';
import {permissionSet,permittedMenus} from '#lib/server/pc/access.ts';

export const GET=query(event=>{
  const grants=permissionSet(authorize(event).staff.id);
  const needle=(event.url.searchParams.get('search')??'').trim().toLowerCase();
  return {menus:permittedMenus(grants).filter(m=>[m.code,m.title,...(m.fields??[]).map(f=>f.label)]
    .some(v=>v.toLowerCase().includes(needle)))};
});
