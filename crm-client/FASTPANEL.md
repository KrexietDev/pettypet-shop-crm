# PettyPet CRM для FastPanel

## 1. База данных

В FastPanel создайте MySQL-базу и пользователя. Таблицы создаются автоматически при первом запросе к API.

Если хотите создать таблицы вручную, импортируйте файл:

`dist/api/schema.sql`

## 2. Настройка API

После сборки скопируйте:

`dist/api/config.example.php`

в:

`dist/api/config.php`

И впишите реальные доступы:

```php
<?php
declare(strict_types=1);

const DB_HOST = 'localhost';
const DB_NAME = 'имя_базы';
const DB_USER = 'пользователь_базы';
const DB_PASS = 'пароль_базы';
const JWT_SECRET = 'длинная_случайная_строка';
```

## 3. Сборка и загрузка

```bash
npm install
npm run build
```

Загрузите содержимое папки `dist` в корень сайта на FastPanel.

## 4. Вход

При первом запросе API создаст администратора:

Логин: `admin`

Пароль: `1234`

После входа поменяйте пароль в базе или добавьте отдельный экран смены пароля.
