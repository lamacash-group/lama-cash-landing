import React from "react";
import {Metadata} from "next";
import {setRequestLocale} from "next-intl/server";
import {routing} from "@/app/i18n/routing";
import {getCanonicalUrl, getAlternateLanguages} from "@/lib/seo";

export function generateStaticParams() {
    return routing.locales.map((locale) => ({locale}));
}

export async function generateMetadata({params}: {params: Promise<{ locale: string }>}): Promise<Metadata> {
    const {locale} = await params;
    setRequestLocale(locale);

    const titles: Record<string, string> = {
        uk: 'Правила та умови надання послуг | LAMA CASH',
        ru: 'Правила и условия предоставления услуг | LAMA CASH',
        en: 'Terms of Service & Exchange Agreement | LAMA CASH'
    };

    const descriptions: Record<string, string> = {
        uk: 'Офіційні правила та умови надання послуг обміну цифрових та фіатних активів LAMA CASH. Порядок взаєморозрахунків, фіксація курсу, зобов’язання сторін.',
        ru: 'Официальные правила и условия предоставления услуг обмена цифровых и фиатных активов LAMA CASH. Порядок взаиморасчетов, фиксация курса, обязательства сторон.',
        en: 'Official terms of service and exchange user agreement of LAMA CASH. Exchange execution rules, rate locking, mutual obligations, and dispute resolution.'
    };

    const title = titles[locale] || titles.uk;
    const description = descriptions[locale] || descriptions.uk;
    const canonical = getCanonicalUrl(locale, '/terms');

    return {
        title,
        description,
        alternates: {
            canonical,
            languages: getAlternateLanguages('/terms'),
        },
        openGraph: {
            title,
            description,
            url: canonical,
            siteName: "LAMA CASH",
            type: "website",
            locale: locale === "ru" ? "ru_RU" : locale === "en" ? "en_US" : "uk_UA",
            images: [
                {
                    url: "/og/og-image.png",
                    width: 1200,
                    height: 630,
                    alt: title,
                },
            ],
        },
        twitter: {
            card: "summary_large_image",
            title,
            description,
            images: ["/og/og-image.png"],
        },
    };
}

interface TermsContent {
    title: string;
    subtitle: string;
    lastUpdated: string;
    sections: Array<{
        num: string;
        title: string;
        paragraphs?: string[];
        bullets?: string[];
    }>;
}

const termsData: Record<string, TermsContent> = {
    uk: {
        title: "Правила сервісу та умови обміну",
        subtitle: "Публічна угода про порядок надання послуг обміну криптовалют, електронних коштів та готівкових активів LAMA CASH",
        lastUpdated: "Останнє оновлення: 26 листопада 2026 р.",
        sections: [
            {
                num: "1",
                title: "Предмет угоди та визначення термінів",
                paragraphs: [
                    "1.1 Ця Угода (далі — «Правила») регулює відносини між сервісом LAMA CASH (далі — «Сервіс») та дієздатною фізичною або юридичною особою (далі — «Клієнт»), яка використовує вебсайт lama-cash.com та оформлює заявки на обмін цифрових активів і валют.",
                    "1.2 Послугою Сервісу є надання технічної та фінансової інфраструктури для купівлі, продажу та конвертації криптовалютних активів, готівкових коштів та платіжних систем відповідно до оформленої заявки.",
                    "1.3 Здійснення Клієнтом будь-яких дій з оформлення заявки на Сайті свідчить про повне, безумовне прийняття цих Правил та Політики KYC/AML."
                ]
            },
            {
                num: "2",
                title: "Порядок створення та оплати заявки",
                paragraphs: [
                    "2.1 Клієнт самостійно формує заявку через форму калькулятора або через офіційного верифікованого менеджера Telegram (@lama_cash_manager).",
                    "2.2 Клієнт зобов'язаний надати точні та актуальні контактні дані (дійсний нікнейм Telegram, опціонально телефон та email) та перевірити правильність реквізитів і відповідність стандарту блокчейн-мережі (TRC20, ERC20, BEP20, Polygon тощо).",
                    "2.3 Оплата заявки Клієнтом має бути здійснена протягом регламентного часу (за замовчуванням — 30 хвилин для онлайн-платежів або у погоджений термін для готівкових візитів)."
                ]
            },
            {
                num: "3",
                title: "Фіксація курсу та перерахунок",
                paragraphs: [
                    "3.1 Курс обміну розраховується на основі світових біржових котирувань та ринкових маркет-мейкерів на момент створення заявки і фіксується на встановлений тайм-слот після погодження з менеджером.",
                    "3.2 У разі затримки оплати Клієнтом, суттєвої зміни ринкового курсу понад 0.5% до моменту підтвердження транзакції в блокчейні або зміни суми, Сервіс залишає за собою право перерахувати підсумкову суму за фактичним ринковим курсом на момент зарахування коштів або повернути кошти за вирахуванням витрат мережі.",
                    "3.3 Транзакція вважається сплаченою після отримання необхідної кількості підтверджень мережі блокчейн (від 1 до 12 підтверджень залежно від активу)."
                ]
            },
            {
                num: "4",
                title: "Обов'язкова перевірка AML та безпека",
                paragraphs: [
                    "4.1 Усі криптовалютні активи, які надходять від Клієнта, проходять автоматичну попередню та поглиблену перевірку на відповідність Політиці KYC/AML.",
                    "4.2 Якщо від Клієнта надходять кошти з неприпустимо високим показником ризику (Darknet, Sanctions, Stolen, Ransomware тощо), Сервіс призупиняє операцію та діє строго згідно з Політикою KYC/AML (запит верифікації особи або повернення на вихідну адресу за вирахуванням комісій)."
                ]
            },
            {
                num: "5",
                title: "Відповідальність сторін та обмеження",
                paragraphs: [
                    "5.1 Сервіс не несе відповідальності за помилки, допущені Клієнтом при зазначенні номерів гаманців, тегів (Memo/Destination Tag), номерів карток або виборі невідповідної блокчейн-мережі. Відправлені за помилковими реквізитами Клієнта активи поверненню не підлягають.",
                    "5.2 Сервіс не несе відповідальності за затримки або збої, викликані нестабільною роботою блокчейн-мереж, форками, оновленнями протоколів, банківськими лімітами або діями фінансового моніторингу сторонніх платіжних систем.",
                    "5.3 Клієнт несе персональну відповідальність за сплату податків та зборів відповідно до законодавства своєї країни резиденції."
                ]
            },
            {
                num: "6",
                title: "Порядок врегулювання спорів та підтримка",
                paragraphs: [
                    "6.1 Будь-які спірні питання вирішуються шляхом переговорів через офіційні канали підтримки Сервісу.",
                    "6.2 Претензії щодо виконаних заявок приймаються протягом 24 годин з моменту завершення операції за наявності номера заявки та квитанції транзакції (TxID).",
                    "6.3 Офіційні контакти служби підтримки: Telegram-менеджер @lama_cash_manager, email: support@lama-cash.com."
                ]
            }
        ]
    },
    ru: {
        title: "Правила сервиса и условия обмена",
        subtitle: "Публичное соглашение о порядке предоставления услуг обмена криптовалют, электронных денег и наличных средств LAMA CASH",
        lastUpdated: "Последнее обновление: 26 ноября 2026 г.",
        sections: [
            {
                num: "1",
                title: "Предмет соглашения и общие положения",
                paragraphs: [
                    "1.1 Настоящее Соглашение (далее — «Правила») определяет порядок и условия предоставления услуг сервисом LAMA CASH (далее — «Сервис») дееспособным физическим и юридическим лицам (далее — «Клиент»), оформившим заявку на обмен через веб-сайт lama-cash.com.",
                    "1.2 Сервис предоставляет программно-технические и консультационные услуги по конвертации, покупке и продаже цифровых валют, наличных средств и платежных балансов.",
                    "1.3 Оформление заявки на Сайте означает полное и безоговорочное согласие Клиента со всеми пунктами настоящих Правил и Политикой KYC/AML."
                ]
            },
            {
                num: "2",
                title: "Порядок создания и оплаты заявок",
                paragraphs: [
                    "2.1 Заявка формируется Клиентом на Сайте или через официального подтвержденного менеджера Telegram (@lama_cash_manager).",
                    "2.2 Клиент обязуется указывать корректные реквизиты получения средств, действующий контактный Telegram-аккаунт и сверять стандарты блокчейн-сетей (TRC20, ERC20, BEP20, Polygon и др.).",
                    "2.3 Оплата должна быть произведена Клиентом в течение срока действия заявки (30 минут для безналичных и криптовалютных направлений или в согласованный временной слот для наличных визитов)."
                ]
            },
            {
                num: "3",
                title: "Фиксация обменного курса и перерасчет",
                paragraphs: [
                    "3.1 Курс обмена фиксируется на основании рыночных биржевых котировок при подтверждении заявки на согласованный временной интервал.",
                    "3.2 В случае задержки поступления депозита Клиента, резкого колебания рыночного курса свыше 0.5% до момента подтверждения транзакции в сети блокчейн, Сервис оставляет за собой право произвести перерасчет по актуальному рыночному курсу либо оформить возврат средств.",
                    "3.3 Оплата признается полученной после набора необходимого числа подтверждений в соответствующей сети блокчейн."
                ]
            },
            {
                num: "4",
                title: "Обязательный AML-мониторинг",
                paragraphs: [
                    "4.1 Все входящие криптовалютные переводы подлежат автоматической проверке через аналитические сервисы безопасности.",
                    "4.2 При выявлении связей транзакции с криминальными источниками или превышении порогов риска Сервис действует в строгом соответствии с Политикой KYC/AML (приостановка операции до верификации либо возврат на адрес отправки с удержанием сетевой комиссии)."
                ]
            },
            {
                num: "5",
                title: "Ответственность сторон",
                paragraphs: [
                    "5.1 Клиент несет полную ответственность за правильность указания адресов кошельков, тегов/мемо и банковских реквизитов. Средства, отправленные по неверно указанным Клиентом данным, возврату не подлежат.",
                    "5.2 Сервис не несет ответственности за непредвиденные сбои, вызванные задержками блокчейн-сетей, техническими работами банков или блокировками внешних платежных шлюзов.",
                    "5.3 Клиент гарантирует ненарушение налогового и финансового законодательства своей юрисдикции при проведении обменных операций."
                ]
            },
            {
                num: "6",
                title: "Разрешение споров и поддержка",
                paragraphs: [
                    "6.1 Все обращения и спорные ситуации рассматриваются службой поддержки в оперативном порядке при предоставлении номера заявки и хэша транзакции (TxID).",
                    "6.2 Официальные контакты: Telegram @lama_cash_manager, email службы поддержки: support@lama-cash.com."
                ]
            }
        ]
    },
    en: {
        title: "Terms of Service & Exchange Agreement",
        subtitle: "Public exchange terms, transaction processing regulations, and user agreement of LAMA CASH",
        lastUpdated: "Last updated: November 26, 2026",
        sections: [
            {
                num: "1",
                title: "Subject of Agreement & Definitions",
                paragraphs: [
                    "1.1 This Terms of Service agreement (the 'Agreement') establishes the terms and conditions between LAMA CASH (the 'Service') and any legally capable individual or corporate entity (the 'Customer') utilizing lama-cash.com for digital asset exchange.",
                    "1.2 The Service provides technical execution and facilitation for buying, selling, and converting digital assets, cash funds, and electronic payment instruments.",
                    "1.3 Initiating an exchange request signifies complete and unconditional acceptance of these Terms and our KYC/AML Policy."
                ]
            },
            {
                num: "2",
                title: "Order Placement and Payment Guidelines",
                paragraphs: [
                    "2.1 The Customer creates an exchange request via the website calculator or through an official verified Telegram manager (@lama_cash_manager).",
                    "2.2 The Customer is strictly responsible for providing accurate destination payment details, destination blockchain network standards (TRC20, ERC20, BEP20, etc.), and a valid Telegram handle.",
                    "2.3 Payments must be fulfilled within the designated settlement window (30 minutes for automated directions or scheduled appointment slot for cash fulfillment)."
                ]
            },
            {
                num: "3",
                title: "Exchange Rate Locking & Recalculation",
                paragraphs: [
                    "3.1 Rates are calculated based on real-time market liquidity and locked for the designated settlement window upon order confirmation.",
                    "3.2 In the event of payment delays or market volatility exceeding 0.5% prior to blockchain confirmation, the Service reserves the right to recalculate the final output amount based on real-time market price at deposit arrival, or issue a refund.",
                    "3.3 A cryptocurrency deposit is deemed completed once it attains the required number of on-chain network confirmations."
                ]
            },
            {
                num: "4",
                title: "Mandatory AML Compliance",
                paragraphs: [
                    "4.1 All inbound digital currency deposits are subject to automated KYT risk scoring pursuant to the KYC/AML Policy.",
                    "4.2 Should an incoming transaction exhibit high-risk indicators or illicit connections, the Service will suspend the transaction and enforce procedures detailed in the KYC/AML Policy."
                ]
            },
            {
                num: "5",
                title: "Limitation of Liability",
                paragraphs: [
                    "5.1 The Service bears no liability for losses resulting from incorrect wallet addresses, omitted destination tags (Memo), or unsupported network choices entered by the Customer.",
                    "5.2 The Service is not liable for operational delays caused by blockchain network congestion, forks, third-party payment provider restrictions, or regulatory compliance reviews.",
                    "5.3 The Customer is solely responsible for fulfilling tax liabilities within their respective jurisdiction."
                ]
            },
            {
                num: "6",
                title: "Dispute Resolution and Support",
                paragraphs: [
                    "6.1 Claims and inquiries must be submitted with the corresponding Order ID and blockchain transaction hash (TxID).",
                    "6.2 Official customer assistance is available through Telegram @lama_cash_manager and email: support@lama-cash.com."
                ]
            }
        ]
    }
};

export default async function TermsPage({params}: {params: Promise<{ locale: string }>}) {
    const {locale} = await params;
    setRequestLocale(locale);

    const content = termsData[locale] || termsData.uk;

    return (
        <div className="flex flex-col w-full overflow-hidden">
            <div className="min-h-screen w-full bg-[linear-gradient(10.25deg,#3C157F_-9.46%,#7134C2_40.87%,#171717_93.06%)] py-12 px-4 md:px-8 font-rubik text-white/90">
                <div className="max-w-4xl mx-auto bg-black/30 backdrop-blur-xl border border-white/10 rounded-[2rem] p-6 sm:p-10 md:p-12 shadow-2xl">
                    <header className="border-b border-white/10 pb-6 mb-8">
                        <span className="inline-block text-xs uppercase tracking-widest font-bold text-[#41B4F2] bg-[#41B4F2]/10 border border-[#41B4F2]/20 px-3 py-1 rounded-full mb-4 font-sans">
                            Terms & User Agreement
                        </span>
                        <h1 className="text-2xl sm:text-3xl md:text-5xl font-extrabold uppercase font-getvoip tracking-tight text-white leading-tight">
                            {content.title}
                        </h1>
                        <p className="mt-3 text-sm sm:text-base text-white/70 max-w-2xl leading-relaxed">
                            {content.subtitle}
                        </p>
                        <p className="mt-2 text-xs text-white/40">{content.lastUpdated}</p>
                    </header>

                    <div className="space-y-8 text-sm sm:text-base leading-relaxed text-white/80">
                        {content.sections.map((section) => (
                            <section key={section.num} className="border-b border-white/5 pb-6 last:border-b-0">
                                <h2 className="text-lg sm:text-xl font-bold text-white mb-3 flex items-baseline gap-2 font-getvoip uppercase">
                                    <span className="text-[#41B4F2] text-sm font-mono">{section.num}.</span>
                                    <span>{section.title}</span>
                                </h2>
                                {section.paragraphs?.map((p, idx) => (
                                    <p key={idx} className="mb-2.5 last:mb-0">
                                        {p}
                                    </p>
                                ))}
                                {section.bullets && (
                                    <ul className="mt-3 space-y-1.5 list-disc pl-5 text-white/75">
                                        {section.bullets.map((bullet, idx) => (
                                            <li key={idx}>{bullet}</li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
