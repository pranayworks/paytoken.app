-- Games: Chai Pour was replaced by Chai Tower. Lets the scores table take "tower" scores.
-- Run this only if you already ran 068 before 30 Dec 2026 evening; it is safe to run either way.
alter table public.game_scores drop constraint if exists game_scores_game_check;
alter table public.game_scores add constraint game_scores_game_check check (game in ('gulp', 'tower', 'pour'));
notify pgrst, 'reload schema';
