import clinical from './domains/clinical.ts';
import operations from './domains/operations.ts';
import administration from './domains/administration.ts';
import catalog from './menu.json' with {type:'json'};
import type { WorkspaceDefinition } from './workspace-types.ts';

export const workspaceDefinitions:WorkspaceDefinition[]=[...clinical,...operations,...administration];
export const workspaceByCode=new Map(workspaceDefinitions.map(d=>[d.code,d]));
export const menuTitles=new Map(catalog.flatMap(group=>group.menus.map(m=>[m.code,m.title] as const)));

export const correctableMenus=new Set(['2-1','2-2','2-5','3-1','3-1-2','3-1-3','3-1-4','3-2']);
