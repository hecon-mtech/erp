export type WorkspaceValues = Record<string,string | number>;
export type WorkspaceSubject = 'resident'|'staff'|'facility';
export type WorkspaceField = {
  key:string;
  label:string;
  type:'text'|'number'|'date'|'time'|'choice';
  options?:string[];
  required?:boolean;
};
export type WorkspaceDefinition = {
  code:string;
  subject:WorkspaceSubject;
  permissionGroup:string;
  fields?:WorkspaceField[];
  sources?:string[];
};
export type WorkspaceRow = {
  id:number; code:string; date:string; subjectId:string|null; subjectName:string;
  values:WorkspaceValues; recorder:string;
};
