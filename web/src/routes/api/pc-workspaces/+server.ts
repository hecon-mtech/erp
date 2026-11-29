import {query} from '#lib/server/care/http.ts';
import {authorize} from '#lib/server/care/access.ts';
import {permissionSet,permittedMenus} from '#lib/server/pc/access.ts';

export const GET=query(event=>{
  const grants=permissionSet(authorize(event).staff.id);
  const needle=(event.url.searchParams.get('search')??'').trim().toLowerCase();
  const menus=permittedMenus(grants);
  const matches=(menu:typeof menus[number],term:string)=>[menu.code,menu.title,...(menu.fields??[]).map(f=>f.label)]
    .some(label=>label.toLowerCase().includes(term));
  const exact=menus.filter(menu=>matches(menu,needle));
  if(exact.length || !needle)return {menus:exact};
  const terms=needle.split(/\s+/).filter(term=>term.length>1 && !['메뉴','관련','필수','입력','항목','기록','조회'].includes(term));
  const scored=menus.map(menu=>({menu,score:terms.filter(term=>matches(menu,term)).length}));
  const best=Math.max(0,...scored.map(item=>item.score));
  return {menus:scored.filter(item=>best>0 && item.score===best).map(item=>item.menu)};
});
