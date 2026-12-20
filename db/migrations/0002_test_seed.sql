INSERT OR IGNORE INTO keys (id, question, answer_hash, answer_salt, hash_algorithm, hash_iterations, internal_note)
VALUES
  ('key-test-001', '¿Qué palabra aparece en la portada de prueba?', 'a1102057cc4eea7383afe8b09decc14552728cc03becca2c50e3990e790eb12b', 'de710c921c673048afdceba3623f9db1', 'pbkdf2-sha256', 310000, 'Llave de datos de prueba.'),
  ('key-test-002', '¿Cuál es el número del prototipo?', 'c5e321ba3c381d008935357696743b327cf018318de8d2eaf114126bc8b34b63', 'a635e3461d79784f595773ba5287b5d8', 'pbkdf2-sha256', 310000, 'Llave de datos de prueba.');

INSERT OR IGNORE INTO posts (id, slug, title, content_markdown, status, hidden)
VALUES
  ('post-test-001', 'hoja-de-prueba-01', 'Primera hoja', '# Primera hoja\n\nContenido de prueba protegido por llave.', 'published', 0),
  ('post-test-002', 'hoja-de-prueba-02', 'Notas del margen', '# Notas del margen\n\nSegundo contenido de prueba protegido por llave.', 'published', 0),
  ('post-test-003', 'hoja-de-prueba-03', 'Archivo nocturno', '# Archivo nocturno\n\nTercer contenido de prueba protegido por llave.', 'published', 0);

INSERT OR IGNORE INTO post_keys (post_id, key_id)
VALUES
  ('post-test-001', 'key-test-001'),
  ('post-test-002', 'key-test-001'),
  ('post-test-003', 'key-test-002');

INSERT OR IGNORE INTO views (post_id, total)
VALUES ('post-test-001', 0), ('post-test-002', 0), ('post-test-003', 0);

INSERT OR IGNORE INTO tags (id, name, slug)
VALUES ('tag-test-001', 'Prueba', 'prueba');

INSERT OR IGNORE INTO post_tags (post_id, tag_id)
VALUES ('post-test-001', 'tag-test-001'), ('post-test-002', 'tag-test-001'), ('post-test-003', 'tag-test-001');
