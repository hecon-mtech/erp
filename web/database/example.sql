-- Invented training records. Apply once to a template containing the shared training forms.
PRAGMA foreign_keys = ON;
BEGIN;
INSERT INTO resident VALUES
  (1,'예시가람','1940-04-12'), (2,'예시나래','1944-07-08'), (3,'예시다온','1942-10-03');
INSERT INTO admission VALUES
  (1,1,unixepoch('2026-10-01T09:00:00+09:00'),NULL),
  (2,2,unixepoch('2026-10-02T10:00:00+09:00'),unixepoch('2026-11-10T15:00:00+09:00'));
INSERT INTO recognition VALUES
  (1,'2026-09-01','3','2026-10-31'), (1,'2026-11-01','2','2027-10-31'),
  (2,'2026-10-01','3','2027-09-30');
INSERT INTO room_assignment VALUES
  (1,unixepoch('2026-10-01T09:00:00+09:00'),'101호'),
  (1,unixepoch('2026-11-03T14:00:00+09:00'),'202호'),
  (2,unixepoch('2026-10-02T10:00:00+09:00'),'102호');
INSERT INTO staff VALUES ('training:planner','planner@example.test');
INSERT INTO staff_role VALUES ('training:planner','care_worker'),('training:planner','plan_manager'),('training:planner','admissions_clerk');
INSERT INTO assessment(id,admission_id,template_id,assessed_on,status,author_id,completed_by,completed_at)
VALUES (1,1,1000001,'2026-10-01','complete','training:planner','training:planner',unixepoch('2026-10-01'));
INSERT INTO assessment_answer(assessment_id,template_id,item_code,value_json,author_id)
VALUES (1,1000001,'observation','"가상 직원의 식사 도움 관찰 예시"','training:planner');
INSERT INTO care_plan_version(id,admission_id,version_no,previous_id,status,effective_from,effective_until,change_reason,author_id,confirmed_by,confirmed_at) VALUES
 (1,1,1,NULL,'confirmed','2026-10-01','2026-10-31',NULL,'training:planner','training:planner',unixepoch('2026-10-01')),
 (2,1,2,1,'confirmed','2026-11-01',NULL,'도움 정도 변경','training:planner','training:planner',unixepoch('2026-11-01'));
INSERT INTO care_plan_item(plan_id,service_code,assistance_level,frequency,count,scheduled_time,effective_from,responsible_role)
VALUES (1,'meal.lunch','지켜보기','매일',1,'12:00','2026-10-01','care_worker'),
 (2,'meal.lunch','부분 도움','매일',1,'12:00','2026-11-01','care_worker');
INSERT INTO care_plan_evidence VALUES (1,1),(2,1);
INSERT INTO care_plan_meal SELECT id,'일반식' FROM care_plan_item WHERE plan_id IN (1,2) AND service_code='meal.lunch';
COMMIT;
