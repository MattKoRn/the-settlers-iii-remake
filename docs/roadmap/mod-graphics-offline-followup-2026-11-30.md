# Graphics and lifecycle follow-up

The enhanced xBRZ render scale now accounts for device texture and viewport limits as well as the total pixel budget. Large and ultrawide canvases retain edge-aware output by lowering the input sampling resolution as needed; this is not new HD art. Pure scale regression tests added.

Invalid lifecycle timestamps no longer poison the offline profile's saved timestamp; the offline report explicitly distinguishes temporary session rewards from successful persistence. Corrected the camera label to use the profession identifier rather than a non-existent name field and use the available faction fallback in original free-choice map setup.

Verification remains source-only; Bun/browser tests, graphics measurements and real Gold imports are pending.
