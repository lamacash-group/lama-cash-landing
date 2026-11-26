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
        uk: 'Політика KYC / AML | LAMA CASH',
        ru: 'Политика KYC / AML | LAMA CASH',
        en: 'KYC / AML Policy | LAMA CASH'
    };

    const descriptions: Record<string, string> = {
        uk: 'Політика протидії відмиванню коштів (AML) та процедури верифікації клієнтів (KYC) сервісу LAMA CASH. Автоматичний моніторинг KYT та стандарти безпеки.',
        ru: 'Политика противодействия отмыванию средств (AML) и процедуры верификации клиентов (KYC) сервиса LAMA CASH. Автоматический мониторинг KYT и стандарты безопасности.',
        en: 'Anti-Money Laundering (AML) and Know Your Customer (KYC) policy of LAMA CASH. Automated KYT transaction screening and compliance standards.'
    };

    const title = titles[locale] || titles.uk;
    const description = descriptions[locale] || descriptions.uk;
    const canonical = getCanonicalUrl(locale, '/aml-policy');

    return {
        title,
        description,
        alternates: {
            canonical,
            languages: getAlternateLanguages('/aml-policy'),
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

interface AmlContent {
    title: string;
    subtitle: string;
    lastUpdated: string;
    sections: Array<{
        num: string;
        title: string;
        paragraphs?: string[];
        bullets?: string[];
        subsections?: Array<{
            subtitle: string;
            text: string;
        }>;
    }>;
}

const amlData: Record<string, AmlContent> = {
    uk: {
        title: "Політика протидії відмиванню коштів (AML) та верифікації (KYC)",
        subtitle: "Регламент моніторингу транзакцій, оцінки ризиків та запобігання неправомірному використанню сервісу LAMA CASH",
        lastUpdated: "Останнє оновлення: 26 листопада 2026 р.",
        sections: [
            {
                num: "1",
                title: "Загальні положення та правові засади",
                paragraphs: [
                    "1.1 Сервіс LAMA CASH дотримується міжнародних стандартів Групи з розробки фінансових заходів боротьби з відмиванням грошей (FATF), законодавства України у сфері запобігання та протидії легалізації (відмиванню) доходів, одержаних злочинним шляхом, та вимог моніторингових платформ Obmify, WestWallet і AMLBot.",
                    "1.2 Головною метою цієї Політики є запобігання використанню інфраструктури LAMA CASH для легалізації незаконних коштів, фінансування тероризму, розповсюдження зброї масового знищення чи будь-якої іншої протиправної діяльності.",
                    "1.3 Оформлюючи заявку на обмін, Клієнт беззастережно підтверджує, що активи належать йому на законних підставах, не пов'язані з правопорушеннями та не підпадають під прямі або опосередковані міжнародні санкції."
                ]
            },
            {
                num: "2",
                title: "Автоматичний аналіз транзакцій (KYT / AML-скоринг)",
                paragraphs: [
                    "2.1 Кожна вхідна криптовалютна транзакція в автоматичному режимі проходить первинний і поглиблений KYT-аналіз (Know Your Transaction) за допомогою провідних аналітичних баз блокчейн-даних.",
                    "2.2 Усі цифрові активи перевіряються на наявність зв'язків із високоризиковими категоріями («червоними мітками»):"
                ],
                bullets: [
                    "Санкційні списки (OFAC, ЄС, РНБО України, Великобританія, ООН);",
                    "Даркнет-маркетплейси (Darknet Marketplace / Darknet Service);",
                    "Вкрадені активи та несанкціонований доступ (Stolen Coins, Hacks, Exploits);",
                    "Шкідливе програмне забезпечення та вимагання (Ransomware, Malware);",
                    "Шахрайство та фінансові піраміди (Scam, Fraud, Ponzi Schemes);",
                    "Міксери, тумблери та анонімізатори (Mixers, CoinJoin, Wasabi, Tornado Cash);",
                    "Нелегальні гральні платформи без ліцензії (Illegal Gambling);",
                    "Біржі без KYC/AML або біржі з високим рівнем компрометації (High-Risk P2P / Non-Compliant VASP)."
                ]
            },
            {
                num: "3",
                title: "Порогові значення ризику та призупинення операцій",
                paragraphs: [
                    "3.1 Сервіс встановлює допустимий поріг ризику (Risk Score). Якщо загальний показник ризику транзакції перевищує допустимий ліміт або частка будь-якого критичного зв'язку (Darknet, Sanctions, Stolen, Ransomware) перевищує 0.5%, операція негайно призупиняється.",
                    "3.2 Сервіс має право утримати виконання заявки та заблокувати активи до проходження Клієнтом процедури додаткової перевірки особи (KYC) та встановлення джерела коштів (Source of Funds).",
                    "3.3 Призупинення транзакції у межах AML-перевірки не є порушенням умов регламенту виконання заявок з боку LAMA CASH."
                ]
            },
            {
                num: "4",
                title: "Процедура верифікації клієнта (KYC / SoF)",
                paragraphs: [
                    "4.1 У разі спрацювання сигналів високого ризику Клієнту надсилається офіційне повідомлення із запитом на надання наступних верифікаційних матеріалів:",
                    "4.2 Перелік документів для підтвердження особи та активів:"
                ],
                bullets: [
                    "Фото або скан дійсного документа, що посвідчує особу (паспорт громадянина, ID-картка або закордонний паспорт);",
                    "Селфі Клієнта з документом у руках та рукописною запискою із поточною датою, назвою сервісу LAMA CASH та номером заявки;",
                    "Відеоверифікація з озвученням деталей операції та демонстрацією документа;",
                    "Підтвердження джерела походження коштів (Source of Funds / Wealth): відеозапис або скриншоти з особистого кабінету біржі/гаманця з історією купівлі або виведення, довідки про доходи, договори продажу майна або банківські виписки."
                ]
            },
            {
                num: "5",
                title: "Порядок повернення заблокованих коштів (Refund Policy)",
                paragraphs: [
                    "5.1 Якщо за результатами перевірки операцію неможливо завершити через неприйнятно високий рівень ризику або відмову Клієнта від проходження KYC, повернення коштів здійснюється виключно на початкову адресу (гаманець), з якої було здійснено надходження.",
                    "5.2 Повернення здійснюється протягом 7 (семи) банківських днів після надання Клієнтом достовірних підтверджуючих даних про належність адреси відправника.",
                    "5.3 З суми повернення утримуються фактичні мережеві комісії блокчейну (Network Gas Fees) та витрати на проведення технічного розслідування/AML-експертизи в розмірі до 5% від суми.",
                    "5.4 Кошти, внесені до офіційних міжнародних санкційних списків або щодо яких надійшов офіційний правовий запит від правоохоронних органів, не підлягають поверненню до отримання процесуального рішення компетентних органів."
                ]
            },
            {
                num: "6",
                title: "Заборонені та санкційні юрисдикції",
                paragraphs: [
                    "6.1 LAMA CASH не надає послуги та блокує будь-які операції резидентів або коштів, що походять з юрисдикцій, визнаних високоризиковими FATF, а також країн, які перебувають під санкціями.",
                    "6.2 До списку безумовно заборонених юрисдикцій належать: Російська Федерація, Республіка Білорусь, Іран, Північна Корея (КНДР), Сирія, Куба, Судан, М'янма, а також тимчасово окуповані території України."
                ]
            },
            {
                num: "7",
                title: "Контакти відділу комплаєнсу",
                paragraphs: [
                    "7.1 З усіх питань проходження верифікації, надання комплаєнс-документів та розблокування транзакцій звертайтеся до юридичного відділу: aml@lama-cash.com або через офіційну службу підтримки support@lama-cash.com."
                ]
            }
        ]
    },
    ru: {
        title: "Политика противодействия отмыванию средств (AML) и верификации (KYC)",
        subtitle: "Регламент мониторинга транзакций, оценки рисков и предотвращения неправомерного использования сервиса LAMA CASH",
        lastUpdated: "Последнее обновление: 26 ноября 2026 г.",
        sections: [
            {
                num: "1",
                title: "Общие положения и правовые основания",
                paragraphs: [
                    "1.1 Сервис LAMA CASH строго соблюдает международные стандарты Группы разработки финансовых мер борьбы с отмыванием денег (FATF), применимое законодательство в сфере ПОД/ФТ и регуляторные требования мониторинговых платформ Obmify, WestWallet и AMLBot.",
                    "1.2 Главной целью настоящей Политики является недопущение использования инфраструктуры LAMA CASH для легализации доходов, полученных преступным путем, финансирования терроризма и проведения незаконных финансовых операций.",
                    "1.3 Создавая заявку на обмен, Клиент подтверждает, что передаваемые средства принадлежат ему на законных основаниях, не получены преступным путем и не связаны с лицами или структурами под международными санкциями."
                ]
            },
            {
                num: "2",
                title: "Автоматический анализ транзакций (KYT / AML-скоринг)",
                paragraphs: [
                    "2.1 Каждая входящая криптовалютная транзакция проходит автоматический KYT-анализ (Know Your Transaction) в режиме реального времени с использованием признанных аналитических систем.",
                    "2.2 Все поступающие активы проверяются на предмет связей с высокорисковыми и криминальными метками:"
                ],
                bullets: [
                    "Международные санкционные списки (OFAC, ЕС, СНБО Украины, Великобритания, ООН);",
                    "Даркнет-рынки и нелегальные торговые площадки (Darknet Marketplace / Darknet Vendor);",
                    "Украденные средства и взломы протоколов (Stolen Funds, Hacks, Exploits);",
                    "Программы-вымогатели и вредоносное ПО (Ransomware, Malware);",
                    "Финансовые пирамиды и мошеннические схемы (Scam, Fraud, Ponzi);",
                    "Миксеры и сервисы анонимизации (Mixers, CoinJoin, Tornado Cash);",
                    "Нелицензированные и нелегальные игорные платформы (Illegal Gambling);",
                    "Площадки и обменники без процедур KYC/AML (High-Risk P2P / Non-Compliant VASP)."
                ]
            },
            {
                num: "3",
                title: "Пороговые значения риска и приостановка операций",
                paragraphs: [
                    "3.1 Сервисом установлен предельно допустимый совокупный показатель риска (Risk Score). Если транзакция превышает установленный порог или содержит прямые связи с критическими метками (Darknet, Sanctions, Stolen, Ransomware) свыше 0.5%, операция временно блокируется.",
                    "3.2 Сервис вправе заморозить обработку заявки до завершения идентификации Клиента (KYC) и подтверждения источника происхождения активов (Source of Funds).",
                    "3.3 Приостановка обмена в рамках соблюдения регламента AML не рассматривается как неисполнение обязательств со стороны сервиса."
                ]
            },
            {
                num: "4",
                title: "Процедура верификации клиента (KYC / SoF)",
                paragraphs: [
                    "4.1 При выявлении высокого риска Клиенту направляется требование о прохождении верификационных процедур.",
                    "4.2 Перечень запрашиваемых документов и сведений:"
                ],
                bullets: [
                    "Качественная фотография или скан документа, удостоверяющего личность (паспорт, ID-карта, загранпаспорт);",
                    "Селфи Клиента с документом и рукописной запиской с текущей датой, названием LAMA CASH и номером заявки;",
                    "Видеозапись верификации с подтверждением совершения операции;",
                    "Документы, подтверждающие законный источник происхождения средств (скриншоты/видео истории вывода с регулируемой биржи, банковские выписки, подтверждение доходов)."
                ]
            },
            {
                num: "5",
                title: "Условия и регламент возврата средств (Refund Policy)",
                paragraphs: [
                    "5.1 В случае невозможности завершения обмена по причине высокого риска или отказа Клиента от предоставления данных KYC, возврат средств производится строго на тот же адрес кошелька, с которого был получен депозит.",
                    "5.2 Возврат осуществляется в течение 7 (семи) банковских дней после подтверждения Клиентом владения адресом отправки.",
                    "5.3 При возврате удерживаются сетевые комиссии блокчейна (Network Gas Fees) и расходы на технический анализ в размере до 5% от суммы депозита.",
                    "5.4 Средства, заблокированные по прямому запросу уполномоченных правоохранительных органов или фигурирующие в санкционных списках, не возвращаются до вынесения решения компетентным органом."
                ]
            },
            {
                num: "6",
                title: "Запрещенные юрисдикции",
                paragraphs: [
                    "6.1 LAMA CASH не оказывает услуг физическим и юридическим лицам, зарегистрированным или находящимся на территории стран из черного списка FATF и государств под комплексными санкциями.",
                    "6.2 К запрещенным юрисдикциям относятся: Российская Федерация, Республика Беларусь, Иран, КНДР, Сирия, Куба, Судан, Мьянма и временно оккупированные территории Украины."
                ]
            },
            {
                num: "7",
                title: "Контакты отдела комплаенс",
                paragraphs: [
                    "7.1 По всем вопросам предоставления документов и проведения проверок обращайтесь: aml@lama-cash.com или в службу поддержки support@lama-cash.com."
                ]
            }
        ]
    },
    en: {
        title: "Anti-Money Laundering (AML) & Know Your Customer (KYC) Policy",
        subtitle: "Transaction screening, risk evaluation standards, and regulatory compliance of LAMA CASH",
        lastUpdated: "Last updated: November 26, 2026",
        sections: [
            {
                num: "1",
                title: "General Provisions & Regulatory Framework",
                paragraphs: [
                    "1.1 LAMA CASH complies with international recommendations issued by the Financial Action Task Force (FATF), relevant Anti-Money Laundering and Counter-Terrorist Financing (AML/CFT) legislation, and standards established by monitoring platforms Obmify, WestWallet, and AMLBot.",
                    "1.2 The primary objective of this Policy is to prevent LAMA CASH infrastructure from being utilized for money laundering, terrorist financing, proliferation financing, or any fraudulent activities.",
                    "1.3 By submitting an exchange request, the Customer warrants and represents that all deposited funds are legally owned, derived from legitimate sources, and not subject to international sanctions."
                ]
            },
            {
                num: "2",
                title: "Automated Transaction Screening (KYT Analysis)",
                paragraphs: [
                    "2.1 Every inbound cryptocurrency transfer is automatically analyzed in real time through advanced Know Your Transaction (KYT) blockchain intelligence systems.",
                    "2.2 Assets are rigorously checked against high-risk categories and illicit labels:"
                ],
                bullets: [
                    "Sanction lists (OFAC, EU, UN, UK HMT, NSDC of Ukraine);",
                    "Darknet markets and illicit vendor networks (Darknet Marketplace);",
                    "Stolen funds, hacks, protocol exploits, and unauthorized access;",
                    "Ransomware, malware, and extortion networks;",
                    "Scams, fraudulent schemes, and Ponzi programs;",
                    "Mixers, tumblers, CoinJoin, and privacy-enhancing anonymity tools;",
                    "Unregulated and illegal gambling platforms;",
                    "Non-compliant peer-to-peer desks and exchanges operating without KYC/AML controls."
                ]
            },
            {
                num: "3",
                title: "Risk Score Thresholds & Transaction Suspension",
                paragraphs: [
                    "3.1 LAMA CASH enforces strict composite Risk Score thresholds. If an inbound deposit exceeds the allowable risk limit or shows direct exposure (> 0.5%) to critical high-risk labels (Darknet, Sanctions, Stolen Funds, Ransomware), the exchange is halted immediately.",
                    "3.2 The Service reserves the right to freeze the transaction pending comprehensive Customer identification (KYC) and Source of Funds (SoF) verification.",
                    "3.3 Holding a transaction during compliance investigation does not constitute a breach of service terms by LAMA CASH."
                ]
            },
            {
                num: "4",
                title: "Verification Procedures (KYC & Source of Funds)",
                paragraphs: [
                    "4.1 Upon triggering high-risk alerts, the Customer will be requested to complete verification within the compliance framework.",
                    "4.2 Required documentation includes, but is not limited to:"
                ],
                bullets: [
                    "High-resolution photograph or scan of a valid government-issued ID (Passport, National ID card, or Driver's License);",
                    "A selfie photograph holding the ID document and a handwritten note displaying current date, 'LAMA CASH', and the Order ID;",
                    "Video verification confirming the details and intent of the exchange;",
                    "Proof of Source of Funds / Wealth (withdrawal history from a compliant exchange, bank statements, or official income documentation)."
                ]
            },
            {
                num: "5",
                title: "Refund Policy for High-Risk Transactions",
                paragraphs: [
                    "5.1 Where an exchange cannot be fulfilled due to unacceptable risk evaluation or Customer refusal to complete KYC, refunds are executed exclusively to the original sending wallet address.",
                    "5.2 Refunds are processed within 7 (seven) business days following confirmation of address ownership by the Customer.",
                    "5.3 Blockchain network gas fees and administrative analysis expenses up to 5% of the transaction volume are deducted from the refunded sum.",
                    "5.4 Assets subject to official seizure requests from authorized law enforcement or originating from sanctioned entities remain frozen until formal legal release."
                ]
            },
            {
                num: "6",
                title: "Prohibited Jurisdictions",
                paragraphs: [
                    "6.1 LAMA CASH strictly prohibits service provision to individuals, corporations, or funds originating from jurisdictions blacklisted by FATF or subjected to international comprehensive embargoes.",
                    "6.2 Prohibited jurisdictions include: Russian Federation, Republic of Belarus, Iran, North Korea (DPRK), Syria, Cuba, Sudan, Myanmar, and temporarily occupied territories of Ukraine."
                ]
            },
            {
                num: "7",
                title: "Compliance Contact Information",
                paragraphs: [
                    "7.1 For compliance verification and inquiries, please contact our legal team at aml@lama-cash.com or our general support at support@lama-cash.com."
                ]
            }
        ]
    }
};

export default async function AmlPolicyPage({params}: {params: Promise<{ locale: string }>}) {
    const {locale} = await params;
    setRequestLocale(locale);

    const content = amlData[locale] || amlData.uk;

    return (
        <div className="flex flex-col w-full overflow-hidden">
            <div className="min-h-screen w-full bg-[linear-gradient(10.25deg,#3C157F_-9.46%,#7134C2_40.87%,#171717_93.06%)] py-12 px-4 md:px-8 font-rubik text-white/90">
                <div className="max-w-4xl mx-auto bg-black/30 backdrop-blur-xl border border-white/10 rounded-[2rem] p-6 sm:p-10 md:p-12 shadow-2xl">
                    <header className="border-b border-white/10 pb-6 mb-8">
                        <span className="inline-block text-xs uppercase tracking-widest font-bold text-[#5EF6BA] bg-[#5EF6BA]/10 border border-[#5EF6BA]/20 px-3 py-1 rounded-full mb-4 font-sans">
                            Obmify & Regulatory Compliance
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
                                    <span className="text-[#5EF6BA] text-sm font-mono">{section.num}.</span>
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
