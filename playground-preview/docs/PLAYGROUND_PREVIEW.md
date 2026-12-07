# Apple Design Playground · preview

[Открыть на GitHub Pages](https://wsq4kar.github.io/apple-design-skill/playground-preview/playground/)

| Раздел | Desktop | Mobile |
|---|---|---|
| Главная · SVG и WebGL2-линза | [Desktop](playground-preview/home-desktop.png) | [Mobile](playground-preview/home-mobile.png) |
| Visual Precision | [Desktop](playground-preview/precision-desktop.png) | [Mobile](playground-preview/precision-mobile.png) |
| Motion Studio | [Desktop](playground-preview/motion-desktop.png) | [Mobile](playground-preview/motion-mobile.png) |
| Liquid Glass | [Desktop](playground-preview/glass-desktop.png) | [Mobile](playground-preview/glass-mobile.png) |
| Components | [Desktop](playground-preview/components-desktop.png) | [Mobile](playground-preview/components-mobile.png) |
| Music | [Desktop](playground-preview/music-desktop.png) | [Mobile](playground-preview/music-mobile.png) |
| Finance | [Desktop](playground-preview/finance-desktop.png) | [Mobile](playground-preview/finance-mobile.png) |
| Settings | [Desktop](playground-preview/settings-desktop.png) | [Mobile](playground-preview/settings-mobile.png) |
| Professional Workspace | [Desktop](playground-preview/workspace-desktop.png) | [Mobile](playground-preview/workspace-mobile.png) |

## Визуальное ревью

Главная ведёт от названия и действия к одной SVG-композиции. Стекло остаётся на интерактивной линзе. Precision и Motion держат образец и инспектор рядом на широком экране и выстраивают их последовательно на мобильном. Showcase сохраняет общую навигацию и различает характер продуктов через типографику, плотность и материалы. [Design Intelligence](../nexus-design/references/design-intelligence.md) · [Apple Reference System](../nexus-design/references/apple-reference-system.md)

При сравнении использованы C1 и C3 для связи заголовка с содержанием и группировки, C2 для перестройки композиции, F1–F4 для текстовых и цветовых ролей, I1–I2 для движения по событию и функционального стекла. Прямой доступ к ряду официальных страниц Apple блокирует прокси. Исходники официальных примеров и сохранённый HIG доступны с указанными в каталоге ограничениями. Полноценное визуальное сравнение на нативном Apple-устройстве остаётся непроверенным.

После просмотра убрана конкуренция двух насыщенных кнопок на главной, увеличен интервал между строками заголовка, добавлена стабильная подложка подписи линзы. Уменьшение размера заголовка на узком экране сохраняет читаемость полного слова при увеличенном тексте. Для встроенной оптической лаборатории выбран линейный фон по умолчанию. Все исходные сцены доступны в её контролах.

Visual Quality Gate для главной дал 92/100 по экспертной рубрике. Во всех 12 сочетаниях ширины, темы и доступности цифровой аудит не нашёл критических и серьёзных дефектов. Отмечено отклонение адаптивных отступов от сетки. При визуальном ревью просмотрены девять экранов на desktop и mobile. Сценарии Playwright отдельно проверяют клавиатуру, ширину, интерактивные параметры, фильтры, переходы и работу рендерера, включая две плотности Auto. Desktop- и mobile-скриншоты сняты в Chromium на Linux. Замеров частоты кадров или теплового режима на iPhone не проводилось.

## Как повторить

Из `nexus-design` с установленным Chromium Playwright запустить `npm run test:playground -- ../docs/playground-preview`. Для планшета использовать `NEXUS_PLAYGROUND_TABLET=1 npm run test:playground`. Отдельный стенд сравнений описан в [Visual Precision Lab](VISUAL_PRECISION.md).

Preview размещается в отдельном каталоге `playground-preview/` источника GitHub Pages `glass-v3`. Каталог содержит статическую копию сайта и его локальных зависимостей. Существующий корень и маршруты опубликованного сайта сохраняются. Настройки Pages и ветка main для этого размещения не меняются.
