/**
 * The buyer's ladder, from free search to fitting out the flat.
 * Platform prices are our own pilot prices. Partner lawyers set and invoice
 * their own fees; we show only the range they quoted us as a guide and take
 * no share of them. Shared by the page, the request form, the API and admin.
 */

export type PackageId =
  | "free" | "report" | "architect"           // existing, paid online
  | "pre_deposit" | "onsite" | "deal"          // before and at the deal
  | "second_budget" | "design" | "handover";   // after the deal

export type Stage = "choose" | "deposit" | "after";

export interface PackageStep {
  id: PackageId;
  n: number;
  stage: Stage;
  title: string;
  short: string;              // one line for cards
  includes: string[];
  notIncluded?: string[];
  by: string;                 // who does the work
  priceLabel: string;         // what the buyer sees as our price
  platformCents: number | null;
  partnerFee?: string;        // lawyer fee, invoiced by the lawyer directly
  credit?: string;
  requestable: boolean;       // can be requested from /packages (no payment)
  needsProperty?: boolean;
  needsArea?: boolean;
  needsContract?: boolean;    // offered only after a signed preliminary contract
}

export const STAGES: Record<Stage, { title: string; hint: string }> = {
  choose: { title: "Избираш имот", hint: "Безплатно и евтино: разбираш какво не знаеш." },
  deposit: { title: "Преди капарото и при сделката", hint: "Тук рискът е най-голям — капаро от 10–20% от цената." },
  after: { title: "След сделката", hint: "Вторият бюджет: довършване, обзавеждане, приемане." },
};

export const PACKAGES: PackageStep[] = [
  {
    id: "free", n: 0, stage: "choose", title: "Търсене и чеклист",
    short: "Задължителни и желателни условия, сравнение до 3 имота, списък какво да поискаш от продавача.",
    includes: ["Търсене с условия „задължително“ и „желателно“", "Една карта за имот с всички оферти и историята на цената", "Сравнение до 3 имота", "Безплатен чеклист „какво да поискам преди капарото“ (на тази страница)"],
    by: "Платформата", priceLabel: "0 €", platformCents: 0, requestable: false,
  },
  {
    id: "report", n: 1, stage: "choose", title: "Basic — анализ на един имот",
    short: "Несъответствия в обявата, липсващи данни и конкретни въпроси за оглед.",
    includes: ["Първо проверяваме дали данните стигат — иначе не предлагаме плащане", "Обявата срещу плана и описанието", "Липсващи данни и въпроси за огледа"],
    notIncluded: ["Присъда „купи / не купувай“", "Проверка на собственост и тежести"],
    by: "Платформата", priceLabel: "19 €", platformCents: 1900, requestable: false,
  },
  {
    id: "architect", n: 2, stage: "choose", title: "Pro и Premium",
    short: "Pro: функционален анализ, диапазон за ремонт, общ бюджет, аргументи за преговори. Premium: плюс писмено становище от архитект.",
    includes: ["Pro 49 € — всичко от Basic плюс функционален анализ по план, ремонт с допускания, общ бюджет, преговори", "Premium 149 € — Pro плюс преглед и писмено становище от архитект", "Premium се публикува след одобрение от архитекта"],
    notIncluded: ["Оглед на място", "Нови размери, които не са в плана"],
    by: "Платформата + архитект", priceLabel: "49 € / 149 €", platformCents: 4900, requestable: false,
  },
  {
    id: "pre_deposit", n: 3, stage: "deposit", title: "Пакет „Преди капарото“",
    short: "Архитект + адвокат партньор преди да дадеш капаро. Обща справка с отворените въпроси.",
    includes: ["Доклад + въпрос към архитект", "Списък с документите, които да поискаш", "Проверка от адвокат партньор: собственост, тежести, възбрани, кадастър", "Обща справка с отворените въпроси — без присъда"],
    by: "Архитект + адвокат партньор", priceLabel: "99 €",
    platformCents: 9900, partnerFee: "Адвокатът — ориентир 149–199 €, по негов договор и фактура",
    requestable: true, needsProperty: true,
  },
  {
    id: "onsite", n: 4, stage: "deposit", title: "Оглед на място с архитект",
    short: "До 1,5 часа в София. Описваме само видяното.",
    includes: ["Оглед до 1,5 ч в София", "Бележки и снимки само за видяното", "Мерки само ако са взети на място"],
    notIncluded: ["Конструктивна експертиза (само с инженер, по оферта)"],
    by: "Архитект", priceLabel: "169 €", platformCents: 16900,
    credit: "Приспада се изцяло от „Втори бюджет“ или от проект — за всеки имот, не само за огледания.",
    requestable: true, needsProperty: true,
  },
  {
    id: "deal", n: 5, stage: "deposit", title: "Сделка / покупка „на зелено“",
    short: "Адвокат за договорите и архитект за техническото приложение.",
    includes: ["Адвокат: предварителен договор с клауза за капаро, срокове по Акт 14/15/16 и неустойки", "Адвокат: преглед на нотариалния акт и присъствие при нотариуса", "Архитект: преглед на спецификацията за довършване и сравнение на одобрения проект с кадастъра"],
    by: "Адвокат партньор + архитект", priceLabel: "149 €",
    platformCents: 14900, partnerFee: "Адвокатът — ориентир 450–715 €, по негов договор и фактура",
    requestable: true, needsProperty: true,
  },
  {
    id: "second_budget", n: 6, stage: "after", title: "„Втори бюджет“",
    short: "Колко ще струва довършването — в три нива, преди да се ангажираш с фирма.",
    includes: ["Ориентировъчна сметка за довършване в три нива (икономично, стандарт, по-високо)", "2D разпределение на обзавеждането", "Списък с решения, които трябва да вземеш преди Акт 16"],
    notIncluded: ["Работен проект", "Оферта от строителна фирма"],
    by: "Архитект", priceLabel: "249 €", platformCents: 24900,
    credit: "Приспада се от проект — за всеки имот.",
    requestable: true, needsArea: true,
  },
  {
    id: "design", n: 7, stage: "after", title: "Интериорен проект",
    short: "Концепция → работни чертежи → надзор. Файловете са твои след всеки етап.",
    includes: ["Пакети по m²: концепция, работни чертежи, авторски надзор", "Предаване на файловете след всеки етап", "Авторски надзор 50–80 € на посещение"],
    by: "Архитект", priceLabel: "28–45 €/m²", platformCents: null,
    credit: "От цената се приспадат до 300 € от „Оглед“ и „Втори бюджет“.",
    requestable: true, needsArea: true, needsContract: true,
  },
  {
    id: "handover", n: 8, stage: "after", title: "Приемане от строителя",
    short: "Оглед при Акт 16 или при предаване. Протокол със снимки.",
    includes: ["Оглед при Акт 16 или при предаване", "Протокол само с видени и снимани забележки", "Основа за претенции по 5-годишната гаранция за довършителните работи"],
    notIncluded: ["Конструктивна експертиза (само с инженер, по оферта)"],
    by: "Архитект", priceLabel: "199 €", platformCents: 19900, requestable: true, needsArea: true,
  },
];

export const REQUESTABLE = PACKAGES.filter((p) => p.requestable).map((p) => p.id);
export const packageById = (id: string) => PACKAGES.find((p) => p.id === id);

/** Old request types from the property page map onto the ladder. */
export const REQUEST_LABEL: Record<string, string> = {
  lawyer: "Адвокат (стара заявка)",
  ...Object.fromEntries(PACKAGES.map((p) => [p.id, `${p.n}. ${p.title}`])),
};
