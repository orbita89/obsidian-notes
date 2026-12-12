---
tags: [nexus, backend, social, api]
module: social
source: .docs/backend/social.md <endpoints>, modules/social/src/lib.rs
updated: 2026-12-05
---
# Social — API

↩ [[Social — обзор]] · [[Social — таблицы]] · [[Social — чат]] · [[Social — лента и подборки]]

> [!info] Общее
> - Все пути — от `/api/v1/social`. Swagger: вкладка **Социальное** (`/api-docs/social.json`, контракт `documents/api/social.json`, обновляется `make openapi`).
> - Адресация: сущность — `slug`, пользователь — `username` (без учёта регистра), коллекция/тема/сообщение — `id`. Неизвестная сущность, неизвестный или заблокированный пользователь — 404.
> - Ошибки `{"error","code"}`; валидация — 400 (часто с `field`), нет прав — 403, нет строки / FK — 404.
> - Пагинация `?limit=1..100&offset=` → `Page {items,total,limit,offset}`; лента и история чата — курсор.
> - «Гость / вошедший» = `Option<AuthUser>`: без заголовка — гость, неверный токен — 401.
> - Middleware `flush_chat_before_social` (`app/src/lib.rs`) перед **любым** REST-запросом модуля дописывает очередь чата ([[Social — чат#Пакетная запись (chat_batcher)]]).

Всего в роутере ~161 операция (`#[utoipa::path]`).

## Комментарии к произведениям, людям и студиям
| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| GET | `/comments?target=entity:dune-2021` | все | `Page<TargetComment>`, старые сверху, ответы в той же ленте с `parent_id`; `target` — `entity:`/`person:`/`studio:` + slug |
| POST | `/comments` | user | `{target, body, parent_id?}` → 201; ответ на ответ — к корню; лимит частоты; лишние поля — 400 |
| DELETE | `/comments/{id}` | автор | 204 (корень — с ответами); 403 чужой; 404 нет/удалён |
| DELETE | `/admin/comments/{id}` | admin | То же для любого |
| GET | `/users/{username}/comments` | гость/вошедший | «Мои комментарии»: `UNION ALL` трёх таблиц комментариев |

## Рецензии и оценки
| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| GET | `/entities/{slug}/reviews` | гость | По умолчанию только с текстом; `all=true` — и оценки |
| GET | `/entities/{slug}/rating` | гость | `{average, count, distribution[10], reactions, …}` |
| GET | `/ratings?slugs=a,b,c` | гость | Средние пачкой (≤100 slug) для сеток каталога |
| GET / PUT / DELETE | `/entities/{slug}/review` | user | Своя (404 нет) / `{rating 1–10, body ≤10 000, is_spoiler}` → 201 создать / 200 заменить; только после выхода (409 `not_released`) / удалить (можно и до выхода) |
| GET | `/users/{username}/reviews` | гость | Включая оценки без текста |
| PUT / DELETE | `/reviews/{id}/vote` | user | `{value: 1\|-1}`; за свою — нельзя; DELETE → 200 `value:null` |
| GET | `/entities/{slug}/votes/mine` | user | `{review_id: ±1}` |
| GET / POST | `/reviews/{id}/comments` | гость / user | Плоский список; `{body}` 1–2000 → 201; к оценке без текста — 409 `review_without_text` |
| DELETE | `/review-comments/{id}` | автор | 204; 403; 404 |

## Лайки, реакции, профиль
| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| GET | `/entities/{slug}/reactions` | гость/вошедший | `{items:[{emoji,count,mine}]}`, по убыванию `count` |
| PUT | `/entities/{slug}/reaction` | user | `{emoji}` → 204; несколько разных; >30 разных у сущности — 409 `reaction_limit` |
| DELETE | `/entities/{slug}/reaction` | user | С телом — эту, без тела — все свои → 204 |
| GET | `/entities/{slug}/reaction` | user | **Устарело**: своя реакция старым видом `{kind}` |
| GET | `/entities/{slug}/likes` · PUT/DELETE `/entities/{slug}/like` | гость / user | `{likes, mine}` / «нравится», идемпотентно, можно до выхода |
| GET | `/collections/{id}/reactions` · PUT/DELETE `/collections/{id}/reaction` | гость / user | 🔥😢🤔😴 (`fire/sad/think/bored`), одна на зрителя |
| GET | `/collections/{id}/likes` · PUT/DELETE `/collections/{id}/like` | гость / user | `{likes, dislikes, mine}`; `{value: 1\|-1}` |
| PUT/DELETE | `/people/{slug}/like` | user | Лайк человека (ISR `/people/{slug}`) |
| GET | `/people/{slug}/likes` | все | `Page<{user, since}>` |
| PUT/DELETE | `/people/{slug}/rating` | user | `{rating 1–10}` → 200 `RatingBrief {average,count}` |
| PUT/DELETE | `/people/{slug}/reaction` | user | `{emoji}` / снять (с телом — эту, без — все) |
| PUT/DELETE | `/users/{username}/like` | user | Лайк профиля; себе — 400 `like_self` |
| GET | `/users/{username}/likes` | все | Кто лайкнул профиль |
| GET | `/users/{username}/likes/given` | гость/вошедший | «Что нравится», `?target=` |
| GET | `/users/{username}` | гость/вошедший | Шапка профиля: счётчики подписок, рецензий, коллекций и пр. |
| GET | `/users?q=` | все | Автодополнение «@»: `q` 1–50, `limit` 1–50 (8), без блокировок обеих сторон |
| GET | `/users/{username}/stats` · `/ratings` · `/marks` | гость/вошедший | Аналитика профиля, список оценок (`?sort=`), отметки (`?kind=`); приватность — `stats::visible` |

## Подписки
| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| PUT / DELETE | `/users/{username}/follow` | user | 204 идемпотентно; на себя — 400 |
| GET | `/users/{username}/followers` · `/following` | гость | `{user, since}`, новые сверху |

## Коллекции
См. также [[Social — лента и подборки#Коллекции]].

| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| GET | `/collections` | гость | Новые публичные коллекции **пользователей**; `?q=` — поиск Tantivy |
| GET | `/collections/featured` | гость | Особые по `featured_position` (массив) |
| GET | `/collections/by-slug/{slug}` | гость | Особая по slug: текущий → 200 `CollectionDetail`; бывший, ещё особая → 200 `{redirect_slug}`; бывший, уже не особая, но публичная → 200 `{redirect_id}` (фронт делает 301); иначе 404 |
| POST | `/collections` | user | `{title, description?, is_public?=true}` → 201 |
| GET / PATCH / DELETE | `/collections/{id}` | гость·владелец / владелец | Деталь с `items`; `title`, `description`, `is_public`, `comments_locked` |
| GET | `/users/{username}/collections` | гость/владелец | Владелец видит приватные |
| GET | `/entities/{slug}/collections` | гость | Публичные, где есть сущность |
| PUT / DELETE | `/collections/{id}/items/{slug}` | владелец | Добавить (201) / изменить (200) `{position?, note?}` / убрать; ≤500 |
| PUT | `/collections/{id}/items` | владелец | Порядок `{entities:[slug…]}` — все пункты ровно по разу |
| GET | `/collections/{id}/related` | гость | Связанные (только публичные) |
| GET / POST | `/collections/{id}/comments` | гость / user | Обсуждение; ответы к корню; 5/мин; закрытое — только admin |
| DELETE | `/collection-comments/{id}` | автор | 204 |

## Форум
| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| GET | `/threads` | гость | `sort=active` (по `last_post_at`) / `new` |
| POST | `/threads` | author+ | `{title 1–200, body 1–20 000, entities 1–10 slug}` → 201 |
| GET / PATCH / DELETE | `/threads/{id}` | гость / автор | Тема + страница `posts`; правка (набор сущностей заменяется целиком) |
| GET | `/entities/{slug}/threads` · `/users/{username}/threads` | гость | |
| POST | `/threads/{id}/posts` | user+ | `{body 1–10 000, parent_id?}` → 201; в закрытой теме нельзя |
| PATCH / DELETE | `/posts/{id}` | автор | Правка ставит `edited_at`; удаление: без ответов — целиком, иначе заглушка |

## Интересы
| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| GET | `/interests` | user | Свои сущности |
| GET / PUT / DELETE | `/entities/{slug}/interest` | user | Кнопка «Следить»; ≤500 → иначе 400 |
| GET | `/interests/people` · `/interests/tags` | user | `Page<{person\|tag, since}>` |
| GET / PUT / DELETE | `/people/{slug}/interest` · `/tags/{slug}/interest` | user | Как у сущностей |

## Чат
Подробно — [[Social — чат]].

| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| GET | `/chats` | user | «Мои чаты» |
| GET | `/chat/{kind}/{slug}` | все | Панель комнаты (`ChatRoomInfo`) |
| GET | `/chat/{kind}/{slug}/messages?before=&limit=` | все | История `{items, next_before}`; `kind` — entity/person/tag/award/room |
| GET | `/chat/search?q=&room=` | все / вход без `room` | FTS по-русски |
| GET / PATCH / DELETE | `/chat/messages/{id}` | все / автор / автор·admin | Перечитать; правка `{body}` 1–2000; мягкое удаление |
| PUT / DELETE | `/chat/{kind}/{slug}/mute` | user | Заглушить |
| PUT / DELETE | `/chat/award/{slug}/membership` | user | Чат премии (`oscar`) / церемонии (`oscar-2024`) |
| POST | `/chat/attachments` | user | multipart, одна картинка → 201 |
| GET | `/chat/attachments/{id}` | как к сообщению | `image/webp` |
| PUT | `/users/{username}/dm` | user | Открыть личку → `ChatRoomInfo` |
| GET / DELETE | `/chat/dm/{id}` | участник | Панель / убрать у себя |
| PUT / DELETE | `/users/{username}/block` · GET `/users/blocked` | user | Блокировки |
| GET / PATCH | `/users/me/chat-settings` | user | `{dm_policy: all\|following\|none}` |
| GET / POST | `/chat/rooms` | все / user | Список (`?sort=active\|members\|new`, `?q=`) / своя комната |
| GET / PATCH / DELETE | `/chat/rooms/{slug}` | все / владелец·admin | |
| PUT / DELETE | `/chat/rooms/{slug}/membership` · `/hidden` | user | Вступить/выйти; скрыть системную |
| POST | `/chat/rooms/{slug}/report` | user | Жалоба `{reason 1–500}` |
| GET | `/admin/chat/rooms/reports` | admin | Комнаты с жалобами |
| POST / PATCH / DELETE | `/admin/chat/rooms[/{slug}]` | admin | Комнаты площадки |

## Личное
| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| GET / PUT / DELETE | `/entities/{slug}/mark` | user | `{kind: later\|done}` |
| GET | `/users/me/marks?kind=` | user | |
| GET | `/users/me/state` | user | Снимок `MyState {version, entities, people, …}` с `ETag` = `user_state.version` |
| GET / PUT / DELETE | `/entities/{slug}/note` · `/people/{slug}/note` | user | Заметка `{body}` ≤10 000 |
| GET | `/users/me/notes?kind=entity\|person` | user | |

### Пометки в читалке книг
> [!tip] Нет в исходной LOD 2 — по коду `annotations.rs`.

| Метод | Путь | Доступ | Что делает |
|---|---|---|---|
| GET / POST | `/books/{slug}/annotations` | user | Свои пометки книги / создать `bookmark` или `highlight` (cfi ≤2000, text ≤2000, color 0–6, note ≤5000, chapter ≤300, fraction 0–1); ≤5000 на книгу; повторная закладка на тот же CFI — та же запись |
| PATCH / DELETE | `/annotations/{id}` | автор | |
| GET | `/users/me/annotations` | user | Все свои, новые сверху |

## Лента
| GET | `/feed?type=review\|thread\|collection&limit=&cursor=` | user | См. [[Social — лента и подборки#Лента]] |
|---|---|---|---|

## Модерация
Только `admin` (иначе 401/403).

| Метод | Путь | Что делает |
|---|---|---|
| POST | `/admin/reputation/recalc` | Пересчитать карму сейчас |
| DELETE | `/admin/reviews/{id}` · `/admin/review-comments/{id}` | Любая рецензия / комментарий |
| DELETE / PATCH | `/admin/collections/{id}` | Удалить любую; правка `title`, `description`, `comments_locked` (не `is_public`) |
| DELETE | `/admin/collection-comments/{id}` | |
| GET | `/admin/collections?q=&public=&featured=` | Поиск любых (ILIKE) |
| POST | `/admin/collections/index/rebuild` | Перестроить индекс Tantivy в фоне |
| PUT / DELETE | `/admin/collections/{id}/featured` | Пометить особой с оформлением / снять |
| PUT / DELETE | `/admin/collections/{id}/items/{slug}` | Состав любой особой (400 `not_featured`) |
| PUT | `/admin/collections/{id}/related` | Заменить связи `{ids}` (≤12) |
| PUT / DELETE | `/admin/collections/{id}/related/{related_id}` | Добавить на позицию / убрать |
| DELETE | `/admin/threads/{id}` · `/admin/posts/{id}` | |
| PUT / DELETE | `/admin/threads/{id}/lock` | Закрыть / открыть |
| DELETE | `/admin/comments/{id}` | |

## Лимиты валидации
| Поле | Правило |
|---|---|
| `rating` | 1–10 |
| `body` рецензии | ≤ 10 000 |
| `title` / `description` коллекции | 1–200 / ≤ 2000 |
| `note` пункта / пунктов | ≤ 1000 / ≤ 500 |
| тема: `title` / `body` / `entities` | 1–200 / 1–20 000 / 1–10 без повторов |
| сообщение форума | 1–10 000 |
| комментарии (рецензии, цели, коллекции) | 1–2000 |
| сообщение чата | 1–2000 |
| заметка | ≤ 10 000 |

## Расхождения и уточнения
- Эндпоинты `annotations.rs` (`/books/{slug}/annotations`, `/annotations/{id}`, `/users/me/annotations`) **отсутствуют** в `<endpoints>` источника.
- В источнике раздел «Рецензии» содержит **дубль** строк `GET/PUT/DELETE /entities/{slug}/reaction` со старым форматом `{"kind": "fire"}`; актуальны эмодзи-реакции, `GET` своей реакции помечен устаревшим.
- Строка `POST /admin/reputation/recalc` и `POST /admin/collections/index/rebuild` в таблице модерации источника имеют лишнюю колонку «admin» (сломанная таблица) — здесь исправлено.
