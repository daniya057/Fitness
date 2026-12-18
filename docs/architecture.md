# Архитектура

Статус: в работе

## Принципы

- Модульный JavaScript (JSX), функциональные компоненты и хуки. Без TypeScript в UI
- UI-экраны отдельно от бизнес-логики
- Сложный фетч и стейт — кастомные хуки
- Структура **по фичам**
- Стили: классы NativeWind. `style={{}}` только если значение динамическое на кадр
- Без `TODO: implement later`, если задачу не отложили явно

## Сейчас в репозитории

```
app/                      # Expo Router: вкладки, админка, инвайт
src/features/
  arena/                  # главная
  workouts/               # каталог, плеер, веса
  calories/               # дневник еды
  checkins/               # опросы и план недели
  friends/                # заявки, ссылка
  auth/                   # вход, AuthContext
  onboarding/
  achievements/
  streaks/
  avatar/
src/lib/day.js            # сутки в часовом поясе человека
src/ui/
server/                   # API :8787, JSON-карточки людей (storage.js — путь к data/users)
data/users/               # файлы аккаунтов (FITNESS_USERS_DIR / FITNESS_DATA_DIR / /var/data)
data/content/             # каталоги тренировок, еды, блюд
docs/
```

TanStack Query, папка `supabase/`, лента `features/feed` — цель, не факт.

## Состояние

- **Сервер** — `data/users/{id}.json` (путь и атомарная запись — `server/storage.js`, `saveUser`), клиент дергает `/me`
- **Клиент** — `AuthContext` кэширует профиль и почту в `src/lib/persist.js`, чтобы сессия переживала перезагрузку, сеть и холодный старт API
- **Zustand** — идущая тренировка и таймер
- Часовой пояс: поле `timeZone`, сутки `YYYY-MM-DD` в этой зоне (дефолт `Europe/Moscow`)

## Навигация

Нижний бар: Главная · Тренировки · Друзья · Калории · Профиль. Портрет.
