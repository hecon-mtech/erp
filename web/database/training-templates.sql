-- Fictional, non-clinical training forms. IDs 1000001 to 1000007 identify the demo namespace.
INSERT OR IGNORE INTO assessment_template_version VALUES
 (1000001,'basic','DEMO_BASIC',1,'연습용 기초평가'),(1000002,'needs','DEMO_NEEDS',1,'연습용 욕구사정'),
 (1000003,'outcome','DEMO_OUTCOME',1,'연습용 급여제공 결과평가'),(1000004,'case_followup','DEMO_CASE',1,'연습용 사례관리 후 평가');
INSERT OR IGNORE INTO assessment_template_item VALUES
 (1000001,'observation','관찰','확인한 사실','text','care_worker',1),
 (1000003,'result','결과','확인한 결과','text','care_worker',1),
 (1000004,'followup','후속평가','후속 관찰 내용','text','care_worker',1);
WITH domains(code,name) AS (VALUES ('physical','신체'),('rehab','재활'),('disease','질병'),('cognition','인지'),
 ('communication','의사소통'),('oral','구강'),('nutrition','영양'),('family','가족 및 환경'),
 ('preference','주관적 욕구'),('resource','자원이용 욕구'),('summary','총평'))
INSERT OR IGNORE INTO assessment_template_item SELECT 1000002,code,name,name||' 확인 내용','text','care_worker',1 FROM domains;

INSERT OR IGNORE INTO assessment_template_version VALUES
 (1000005,'basic','DEMO_FALL',1,'연습용 낙상 평가'),
 (1000006,'basic','DEMO_PRESSURE',1,'연습용 욕창 평가'),
 (1000007,'basic','DEMO_COGNITION',1,'연습용 인지 평가');
INSERT OR IGNORE INTO basic_assessment_category VALUES
 (1000005,'fall'),(1000006,'pressure_injury'),(1000007,'cognition');
INSERT OR IGNORE INTO assessment_template_item VALUES
 (1000005,'observation','낙상','확인한 관찰 내용','text','care_worker',1),
 (1000006,'observation','욕창','확인한 관찰 내용','text','care_worker',1),
 (1000007,'observation','인지','확인한 관찰 내용','text','care_worker',1);
