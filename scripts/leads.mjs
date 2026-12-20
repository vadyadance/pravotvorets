/**
 * Показывает сохранённые заявки в читаемом виде.
 * Запуск: npm run leads
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const leadsFile = join(root, 'data', 'leads.jsonl');

const TOPIC_LABELS = {
  arbitration: 'Арбитражный спор',
  bankruptcy: 'Банкротство и защита бизнеса',
  realty: 'Договоры',
  family: 'Семейный спор',
  inheritance: 'Наследство',
  tax: 'Взыскание ущерба после ДТП и административные споры',
  other: 'Другое',
};

try {
  const raw = await readFile(leadsFile, 'utf8');
  const leads = raw
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));

  if (!leads.length) {
    console.log('Заявок пока нет.');
    process.exit(0);
  }

  leads.forEach((lead, index) => {
    console.log(`\n#${index + 1} · ${new Date(lead.createdAt).toLocaleString('ru-RU')} · ${lead.id}`);
    console.log(`Имя:      ${lead.name}`);
    console.log(`Телефон:  ${lead.phone}`);
    if (lead.email) console.log(`Email:    ${lead.email}`);
    if (lead.topic) console.log(`Тема:     ${TOPIC_LABELS[lead.topic] || lead.topic}`);
    if (lead.message) console.log(`Сообщение:\n${lead.message}`);
  });

  console.log(`\nВсего заявок: ${leads.length}`);
} catch (error) {
  if (error && error.code === 'ENOENT') {
    console.log('Заявок пока нет.');
  } else {
    throw error;
  }
}
