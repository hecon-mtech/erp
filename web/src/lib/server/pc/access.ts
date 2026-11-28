import { db } from '../db.ts';
import { CareError } from '../care/input.ts';
import { requirePermission } from '../care/permissions.ts';
import { workspaceByCode,workspaceDefinitions,menuTitles } from '../../pc/workspaces.ts';

export function definition(code:string|undefined) {
  const menu=workspaceByCode.get(code??'');
  if(!menu) throw new CareError(404,'menu_not_found','지원되는 업무 메뉴를 확인해 주세요.');
  return menu;
}
export function workspaceAccess(staff:string,code:string|undefined,write:boolean) {
  const menu=definition(code);
  if(write&&!menu.fields?.length) throw new CareError(405,'report_only','조회 메뉴입니다. 원기록 메뉴에서 입력해 주세요.');
  requirePermission(staff,'pc.'+menu.permissionGroup+(write?'.write':'.read'));
  if(!write) for(const source of menu.sources??[]){
    const domain=workspaceByCode.get(source);
    requirePermission(staff,domain?'pc.'+domain.permissionGroup+'.read':'care.read');
  }
}
export function permissionSet(staff:string){
  return new Set(db().prepare('SELECT DISTINCT permission FROM role_permission JOIN staff_role USING(role) WHERE staff_id=?').all(staff).map(r=>String(r.permission)));
}

export function permittedMenus(grants:Set<string>){
  if(!grants.has('workspace.access'))return [];
  return workspaceDefinitions.filter(m=>grants.has('pc.'+m.permissionGroup+'.read') && (m.sources??[]).every(code=>{
    const source=workspaceByCode.get(code);
    return grants.has(source?'pc.'+source.permissionGroup+'.read':'care.read');
  })).map(m=>({...m,writable:!!m.fields?.length && grants.has('pc.'+m.permissionGroup+'.write'),title:menuTitles.get(m.code)??m.code}));
}
