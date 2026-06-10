# Network HAR Recorder WS

Chrome-расширение (MV3): запись Network вкладки → HAR в ZIP, просмотр, Send admin (ISSO).

## Установка

1. Скачать `network-har-recorder-ws-v*.zip` из CI (Job **package**) или собрать локально.
2. Распаковать → Chrome → `chrome://extensions` → **Режим разработчика** → **Загрузить распакованное**.

Справка для пользователя — кнопка **Информация** в popup (`guide.txt`).

## Сборка

```bat
build.bat
```

Артефакт: `dist/network-har-recorder-ws-v<version>.zip`

## Разработка

Load unpacked — корень репозитория. После правок — **Обновить** в `chrome://extensions`.

## Состав репозитория

Только файлы расширения: `manifest.json`, `background.js`, `viewer.js`, `popup.*`, `har-utils.js`, `zip.js`, `open.*`, `info.*`, `guide.txt`, скрипты сборки.

## Репозиторий

https://gitlab.services.mts.ru/customer-experience/autotests/network-har-recorder-ws

## GitLab (первый push)

```bash
git remote add origin https://gitlab.services.mts.ru/customer-experience/autotests/network-har-recorder-ws.git
git push -u origin master
```
