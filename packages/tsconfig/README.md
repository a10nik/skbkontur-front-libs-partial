# Набор tsconfig для использовании в Сервисах Контура

[CHANGELOG](./CHANGELOG.md)

Подключайте базовый tsconfig с помощью композиции с множественным extends.

Пример для dual-build библиотеки собираемой для работы в браузерах, поддерживаемых Платформой виджетов:

```json
{
  "extends": [
    "@skbkontur/tsconfig/code-styles/strictest/library/dual-build.json",
    "@skbkontur/tsconfig/hosts/library.json",
    "@skbkontur/tsconfig/targets/browsers/standard.json"
  ]
}
```

Типы базовых tsconfig:

## Папка code-style

На основе рекомендаций авторов TypeScript в переиспользуемом коде должны использоваться самые строгие значения.

## Папка hosts

Описывает значения которые рекомендуется быть для конкретных хостов, исполняющих код.

## Папка targets

Описывает значения, которые рекомендуется для разных версий хостов, исполняющих код.
