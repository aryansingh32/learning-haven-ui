-- Allow browser 'cut' proctoring event (matches @repo/assessment-core PROCTORING_EVENTS).
alter table campus.proctoring_events drop constraint if exists proctoring_events_event_type_check;
alter table campus.proctoring_events add constraint proctoring_events_event_type_check check (event_type in (
  'tab_switch', 'window_blur', 'fullscreen_exit', 'copy', 'cut', 'paste', 'context_menu',
  'device_change', 'multiple_screens', 'devtools_open', 'screenshot_key', 'large_paste', 'camera_off'));
