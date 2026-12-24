-- A break somebody marked by hand, where detection found none.
ALTER TABLE livetv_ad_breaks DROP CONSTRAINT livetv_ad_breaks_method_check;
ALTER TABLE livetv_ad_breaks ADD CONSTRAINT livetv_ad_breaks_method_check
    CHECK (method IN ('fingerprint', 'black_silence', 'logo', 'combined', 'manual'));
