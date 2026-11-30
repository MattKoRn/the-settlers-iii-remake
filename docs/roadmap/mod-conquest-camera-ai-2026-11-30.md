# Original map conquest and polish follow-up

- Imported homogeneous original maps now have an explicitly separate conquest mode with free-for-all elimination, up to twenty players. Starts require a military building for every side, and save identities keep palette slots. Generated starts remain at four players maximum. The original team/campaign scripts are not executed.
- Original translated objectives can group more than 32 supported goals without exceeding condition fan-out; unsupported records still refuse objective mode.
- Camera retains a briefly idle worker and immediately rechecks indoor or treatment subjects; new sessions reset UI/minimap timers. Rival AI decisions are not skipped on ticks advanced by manual orders.
- Military AI spends available observed manna on the lowest-rank troop class with stable ties. AI rejects invalid cadence/quota inputs.
- Scene lookups use engine rule indexes and cull offscreen buildings earlier; viewport tile search includes atlas extents so visible tall/wide sprites do not pop at edges. Original pixel art is retained, xBRZ remains available.
- Invalid initial profile clocks recover to a real timestamp; offline roll loop exits if there are no choices. No reward frequency or schema change.
- Added source regression cases; browser, Bun and real Gold install validation remain pending. Conquest and promotion choices are engineering gameplay decisions.
