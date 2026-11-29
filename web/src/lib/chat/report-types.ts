export type ReportTable = { columns:string[]; rows:(string|number)[][] };
export type ReportSection = { title:string; table:ReportTable };
