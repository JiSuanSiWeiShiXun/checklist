SELECT 'users', count(*) FROM public.users UNION ALL
SELECT 'access_tokens', count(*) FROM public.access_tokens UNION ALL
SELECT 'locations', count(*) FROM public.locations UNION ALL
SELECT 'items', count(*) FROM public.items UNION ALL
SELECT 'scenes', count(*) FROM public.scenes UNION ALL
SELECT 'boxes', count(*) FROM public.boxes UNION ALL
SELECT 'scene_items', count(*) FROM public.scene_items UNION ALL
SELECT 'events', count(*) FROM public.events UNION ALL
SELECT 'requests', count(*) FROM public.requests ORDER BY 1;
