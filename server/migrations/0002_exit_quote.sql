ALTER TABLE snapshots ADD COLUMN exit_bps REAL;
ALTER TABLE snapshots ADD COLUMN exit_failure TEXT CHECK (exit_failure IN ('no_route', 'request_failed'));
ALTER TABLE latest_snapshots ADD COLUMN exit_bps REAL;
ALTER TABLE latest_snapshots ADD COLUMN exit_failure TEXT CHECK (exit_failure IN ('no_route', 'request_failed'));
