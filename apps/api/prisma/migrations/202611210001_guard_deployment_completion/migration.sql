-- Changing the final occupied day can extend a booking without changing its planned end.
CREATE TRIGGER deployment_completion_eligibility
  BEFORE UPDATE OF "completedOn" ON "Deployment"
  FOR EACH ROW
  WHEN (COALESCE(NEW."completedOn", NEW."end") > COALESCE(OLD."completedOn", OLD."end"))
  EXECUTE FUNCTION require_active_employee();
