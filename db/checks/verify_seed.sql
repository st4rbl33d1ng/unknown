SELECT
  (SELECT COUNT(*) FROM keys WHERE id LIKE 'key-test-%') AS test_keys,
  (SELECT COUNT(*) FROM posts WHERE id LIKE 'post-test-%') AS test_posts,
  (SELECT COUNT(*) FROM post_keys WHERE post_id LIKE 'post-test-%') AS test_post_key_links,
  (SELECT COUNT(*) FROM views WHERE post_id LIKE 'post-test-%') AS test_view_counters;
