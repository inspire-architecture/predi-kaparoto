# Настройка на средата

Всичко тук е за **локална работа и тестов режим**. Реални плащания и кампании не се включват: кодът отказва `sk_live` ключ.

Клон: `setup/integrations`. Стек: Next.js 16 (App Router) + TypeScript + Tailwind v4, npm, Node 22.

## 1. Какво има и какво липсва

Цените са посочени само където са сигурни. Останалите провери на страницата с цени на доставчика, преди да планираш бюджет.

| Част | Статус | Предназначение | Цена на използване |
|---|---|---|---|
| Node.js 22 LTS, Git | системни, нужни на твоя компютър | изпълнение и хранилище | безплатни |
| Next.js 16.5.1, React 19, TypeScript, Tailwind 4 | налично | приложение и API | безплатни (отворен код) |
| `@supabase/supabase-js` | налично | PostgreSQL и частно Storage, само от сървъра | SDK безплатен; за плана на проекта провери на страницата с цени на Supabase |
| `@supabase/ssr` | **нарочно не е инсталиран** | — | — |
| `stripe` (SDK) | налично | хостван Checkout, проверка на webhook | SDK безплатен; тестовият режим не таксува; таксите за реални плащания провери на страницата с цени на Stripe |
| Stripe CLI | системен, липсва докато не го инсталираш | локално препращане на webhook, тестови цени | безплатен |
| `@anthropic-ai/sdk` | налично | единственият AI доставчик, през сървърния адаптер `src/lib/ai/gateway.ts` | SDK безплатен; заявките се плащат на токен — провери на страницата с цени на Anthropic |
| `openai` SDK | **нарочно не е инсталиран** | — | — |
| `zod` | налично | проверка на входове и на структурирания AI отговор | безплатен |
| `pdf-lib` + `@pdf-lib/fontkit` | **добавени** | PDF на доклада с вграден Montserrat (кирилица), `src/assets/fonts/` | безплатни; шрифтът е с лиценз OFL |
| Опашка: таблица `jobs` в PostgreSQL + worker | **добавено** | фонови задачи: анализ, CRM, известие | без отделна услуга |
| GoHighLevel API | клиент наличен, **нужен е акаунт и токен** | служебен CRM контакт и събития | провери в плана на своя GoHighLevel акаунт |
| Resend | клиент наличен, **нужен е ключ** | имейл за вход и известие „докладът е готов“ | провери на страницата с цени на Resend |
| Вход с Google | код наличен, **нужен е OAuth client** | втори начин за вход | провери в Google Cloud |
| Vitest | налично | unit и integration тестове | безплатен |
| Playwright | **добавен** като dev зависимост | end-to-end тестове в браузър | безплатен |
| Supabase CLI + Docker | по избор | локална инстанция на базата | безплатни |
| Vercel | проектът е свързан | хостинг | провери на страницата с цени на Vercel |

Защо два пакета от базовата конфигурация не са инсталирани:

- **`@supabase/ssr`** служи за Supabase Auth в браузъра. Тук входът е собствен: еднократен линк по имейл (и Google) с подписана httpOnly бисквитка. Браузърът никога не говори със Supabase, затова и publishable ключ не се използва.
- **`openai`**: вече има работещ адаптер към Anthropic със структуриран изход и проверка със Zod. Адаптерът е единствената врата към платен AI, така че смяната на доставчик е в един файл.

## 2. Команди

Не знам на каква ОС работиш, затова системните инструменти са дадени за macOS и за Windows.

### 2.1 Системни инструменти

macOS (Homebrew):

```bash
brew install node@22 git
```

```bash
brew install stripe/stripe-cli/stripe
```

```bash
brew install supabase/tap/supabase
```

```bash
brew install --cask docker
```

Windows (winget, PowerShell):

```bash
winget install OpenJS.NodeJS.LTS
```

```bash
winget install Git.Git
```

```bash
winget install Stripe.StripeCLI
```

```bash
winget install Supabase.CLI
```

```bash
winget install Docker.DockerDesktop
```

Supabase CLI и Docker трябват само ако искаш локална база. Провери версиите:

```bash
node -v
```

```bash
stripe version
```

Ако някое winget или brew име не се намери, виж официалната страница за инсталация на съответния инструмент.

### 2.2 npm пакети

```bash
git clone https://github.com/inspire-architecture/predi-kaparoto.git
```

```bash
cd predi-kaparoto
```

```bash
git checkout setup/integrations
```

```bash
npm ci
```

```bash
npx playwright install chromium
```

`npm ci` инсталира точно версиите от `package-lock.json`. Добавените в този етап пакети са `pdf-lib`, `@pdf-lib/fontkit` и `playwright` (dev). Те вече са в lock файла; командите, с които са добавени:

```bash
npm i pdf-lib@1.17.1 @pdf-lib/fontkit@1.1.1
```

```bash
npm i -D playwright@1.63.0
```

### 2.3 Външни акаунти

Създай ги сам; ключовете се въвеждат само в `.env.local` или в настройките на хостинга, никога в чат.

1. Supabase — проект в регион в ЕС.
2. Stripe — остани в **Test mode**.
3. Anthropic — API ключ.
4. Resend — потвърден домейн и API ключ.
5. GoHighLevel — отделна тестова локация (sub-account). Виж `GHL_SETUP_BG.md`.
6. Google Cloud — OAuth client тип „Web application“ (по избор).
7. Vercel — проектът вече съществува.

## 3. Конфигурация

```bash
cp .env.example .env.local
```

Попълни `.env.local`. Всяка променлива е описана в `.env.example`. После:

```bash
npm run check:config
```

Командата показва само имена и състояние (✓/✗), никога стойност.

## 4. Supabase

1. Създай проект. Копирай Project URL в `SUPABASE_URL` и service role (secret) ключа в `SUPABASE_SERVICE_ROLE_KEY`.
2. Изпълни миграциите **по ред** в SQL Editor: `supabase/migrations/0001_init.sql`, `0002_accounts.sql`, `0003_listing_submissions.sql`, `0004_backend.sql`.

   Или с CLI, след `supabase link --project-ref <ref>`:

```bash
supabase db push
```

3. Миграция 0001 създава частния bucket `buyer-files` (до 10 MB, само JPEG/PNG/WebP/PDF). Не го прави публичен.
4. RLS е включен на всички таблици **без политики**: ролите anon и authenticated не четат нищо. Достъп има само сървърът, който сам проверява собственост и роля.

## 5. Stripe в тестов режим

Вход в CLI:

```bash
stripe login
```

Три продукта с еднократни цени в евро (1900, 4900 и 14900 евроцента). От всеки отговор вземи `id` на цената (`price_…`):

```bash
stripe products create --name="Анализ на имот — Basic"
```

```bash
stripe prices create --product=<prod_id_basic> --currency=eur --unit-amount=1900
```

```bash
stripe products create --name="Анализ на имот — Pro"
```

```bash
stripe prices create --product=<prod_id_pro> --currency=eur --unit-amount=4900
```

```bash
stripe products create --name="Анализ на имот — Premium"
```

```bash
stripe prices create --product=<prod_id_premium> --currency=eur --unit-amount=14900
```

Запиши трите id в `STRIPE_PRICE_BASIC`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_PREMIUM`. Цена без `--recurring` е еднократна.

Signing secret за локална работа — пусни и остави да работи:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

Командата отпечатва `whsec_…`. Сложи го в `STRIPE_WEBHOOK_SECRET` и рестартирай `npm run dev`.

За публичен адрес създай endpoint в Stripe Dashboard → Developers → Webhooks (Test mode) към `<APP_URL>/api/webhooks/stripe` и включи точно тези събития:

- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.async_payment_failed`
- `checkout.session.expired`
- `charge.refunded`

Signing secret на този endpoint е различен от локалния.

Проба: плати с тестова карта `4242 4242 4242 4242`, произволна бъдеща дата и CVC. Проба на проверката на подписа:

```bash
stripe trigger checkout.session.completed
```

Това събитие е за чужда сесия, затова очакваният резултат е `outcome: "ignored"` — плащане не се потвърждава и задача не се създава.

## 6. Адреси за обратно извикване

| Услуга | Адрес | Защита |
|---|---|---|
| Stripe webhook | `<APP_URL>/api/webhooks/stripe` (старият `/api/stripe/webhook` също работи) | подпис `stripe-signature` върху суровото тяло |
| Google OAuth redirect | `<APP_URL>/api/auth/google/callback` | `state` в httpOnly бисквитка |
| GoHighLevel → нас | `<APP_URL>/api/webhooks/ghl` | заглавка `x-imot-secret` = `GHL_WEBHOOK_SECRET` |
| Worker | `<APP_URL>/api/worker/run` (GET или POST) | `Authorization: Bearer <WORKER_SECRET>` |
| Връщане от Stripe | `<APP_URL>/orders/<id>?back=1` и `?cancelled=1` | страницата само чете статуса от сървъра |

## 7. Как реално работи worker-ът

Задачата за анализ се записва **в същата транзакция**, в която се потвърждава плащането (`pk_confirm_payment`). Ако процесът спре веднага след отговора към Stripe, работата не се губи — тя е в таблицата `jobs`. Нищо не разчита на код, който продължава след HTTP отговора.

Задачите се изпълняват от четири места. Заключването в базата (`for update skip locked`) не позволява две от тях да вземат една и съща задача.

1. **Самата webhook заявка** — след потвърждение пуска до две задачи в рамките на заявката.
2. **Страницата на поръчката** — докато купувачът чака, тя пита `/api/orders/<id>/status`, което също пуска чакащи задачи.
3. **Планировчик към `/api/worker/run`** — `vercel.json` има cron веднъж дневно (03:00 UTC). На план Hobby Vercel позволява само дневен cron, затова за продукция избери едно от двете:
   - Vercel Pro и cron на всяка минута (`"schedule": "* * * * *"` във `vercel.json`); задай `CRON_SECRET` = `WORKER_SECRET`.
   - Supabase `pg_cron` + `pg_net`, които викат адреса всяка минута. Включи двете разширения (Database → Extensions) и изпълни веднъж, като замениш адреса и тайната:

```sql
select cron.schedule(
  'imot-worker',
  '* * * * *',
  $$ select net.http_post(
       url := 'https://<твоят-домейн>/api/worker/run',
       headers := jsonb_build_object('Authorization', 'Bearer <WORKER_SECRET>')
     ); $$
);
```

   Така тайната се пази в базата — ограничи кой има достъп до нея. Спиране: `select cron.unschedule('imot-worker');`

4. **Отделен процес** на VPS или контейнер:

```bash
npm run worker
```

   Еднократно минаване (за проба):

```bash
npm run worker -- --once
```

Повторения: при грешка задачата се връща в опашката с пауза 1, 2, 4, 8 минути; след 5 опита става `dead` и се вижда в админ панела. Изтекла ключалка (5 минути) се поема от следващия worker.

## 8. Стартиране и проверки

```bash
npm run dev
```

```bash
npm run check:config
```

Същата проверка, оценена като продукция (изход 1, ако продажбите биха били блокирани):

```bash
npm run check:config -- --prod
```

```bash
npm run lint
```

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run build
```

End-to-end тестовете искат построено приложение, пуснато с разрешен mock на плащането и с админ токен. В един терминал:

```bash
DATA_DIR=.data-e2e ADMIN_TOKEN=e2e-admin SESSION_SECRET=e2e-secret-e2e-secret-e2e-secret ALLOW_SIMULATED_PAYMENTS=1 npx next start -p 3100
```

В друг:

```bash
E2E_ADMIN_TOKEN=e2e-admin npm run test:e2e -- http://localhost:3100 .data-e2e screenshots
```

В PowerShell променливите се задават с `$env:ИМЕ="стойност"` на отделни редове преди командата.

## 9. Mock режим и какво блокира продажба

**Mock режим** = няма `STRIPE_SECRET_KEY`. Плащането се симулира, CRM е mock в паметта, линкът за вход се показва на екрана, анализът без AI ключ е по правила и е означен като примерен.

- Работи само извън production build (`npm run dev`).
- В production build е изключен, освен ако нарочно зададеш `ALLOW_SIMULATED_PAYMENTS=1` за означено демо или за e2e.
- Никога не работи заедно със Stripe ключ.
- `ALLOW_SIMULATED_PAYMENTS=0` го забранява навсякъде.

**Реална (Stripe) продажба се отказва**, докато липсва критична настройка (`salesBlockers` в `src/lib/configCheck.ts`):

- Извън production build: нужни са само `STRIPE_SECRET_KEY` (тестов) и `STRIPE_WEBHOOK_SECRET`.
- В production build: всички критични — `APP_URL` (https, не localhost), `SESSION_SECRET` (≥32), Supabase URL и ключ, тестов Stripe ключ, `STRIPE_WEBHOOK_SECRET`, `WORKER_SECRET` (≥24), `AI_API_KEY`, `RESEND_API_KEY` + `EMAIL_FROM`, `ADMIN_TOKEN` (≥16).

При блокирана продажба купувачът вижда „Продажбите са спрени, докато настройката не е пълна“ и нищо не се таксува. Premium се продава само при `PREMIUM_AVAILABLE=1`.

## 10. Диагностика

| Симптом | Къде да гледаш |
|---|---|
| Приложението не стартира с грешка за live ключ | `STRIPE_SECRET_KEY` започва със `sk_live_`. Смени го с тестов. |
| Webhook връща 400 `invalid signature` | Грешен `STRIPE_WEBHOOK_SECRET` (локалният от `stripe listen` е различен от този на Dashboard endpoint-а). |
| Webhook връща 503 | Липсва `STRIPE_WEBHOOK_SECRET`. |
| Платено, но поръчката стои „платено“ | Задачата чака worker. Пусни `npm run worker -- --once` или извикай `/api/worker/run`; виж опашката в `/admin`. |
| `outcome: "ignored"` в отговора на webhook-а | Сесията не съвпада с наш запис (сума, поръчка, цена, режим). Нарочно не се потвърждава. |
| Поръчка в „нужно е внимание“ | Неясен резултат от AI или изчерпан лимит на заявки. Има служебна задача в `/admin`; купувачът не плаща отново. |
| `/api/worker/run` връща 403 | Липсва или не съвпада `Authorization: Bearer`. Във Vercel `CRON_SECRET` трябва да е равен на `WORKER_SECRET`. |
| Входът казва „временно не е наличен“ | Supabase е настроен, но няма `RESEND_API_KEY`. |
| „Не е намерено“ за току-що създадена поръчка във Vercel | Няма Supabase: локалният файл не се споделя между инстанции. |
| CRM събития със статус `disabled` | Продукция без `GHL_TOKEN`/`GHL_LOCATION_ID`. След настройка ги пусни отново от `/admin`. |
| CRM събития `dead` или `failed` | `dead` = 5 неуспешни опита при 429/временна грешка; `failed` = отказ 4xx (права на токена, грешно id на поле). |
| PDF без кирилица или грешка за шрифт | Липсват `src/assets/fonts/Montserrat-*.ttf` в деплоя; виж `outputFileTracingIncludes` в `next.config.ts`. |
| Разход за AI „неизвестен“ | Не са зададени `AI_PRICE_INPUT_EUR_PER_MTOK` и `AI_PRICE_OUTPUT_EUR_PER_MTOK`. |

Логовете съдържат само кратки кодове и id на поръчка — без съдържание на документи, имейли или ключове.

## 11. Списък преди пускане

- [ ] Supabase проект, четирите миграции, частен bucket `buyer-files`.
- [ ] Всички критични променливи във Vercel; `npm run check:config -- --prod` завършва без блокери.
- [ ] Stripe endpoint в Test mode с петте събития; пробно плащане с 4242 минава до готов доклад.
- [ ] Пробно възстановяване от Stripe Dashboard маркира поръчката като възстановена.
- [ ] Worker се вика на всяка минута (Vercel Pro cron или Supabase pg_cron) или работи `npm run worker`.
- [ ] Resend с потвърден домейн; имейлът за вход пристига.
- [ ] GoHighLevel по `GHL_SETUP_BG.md`, проверен с тестов контакт в тестова локация. Кампаниите остават изключени.
- [ ] Роля „expert“ е дадена на архитект от `/admin`, преди да се зададе `PREMIUM_AVAILABLE=1`.
- [ ] Прегледани са сроковете за съхранение в `docs/PRIVACY_OPS_BG.md` и текстовете за съгласие.
- [ ] Адвокат е прегледал условията и информацията за обработка на данни.
- [ ] `ALLOW_SIMULATED_PAYMENTS` и `ALLOW_DEMO_LOGIN_LINK` не са зададени в продукция.
- [ ] Live плащания остават изключени: кодът отказва `sk_live`.
