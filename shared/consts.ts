// Общие константы клиента и сервера

export const DOC_DEFAULT = 'board';
export const AREA_W = 1600;
export const AREA_H = 1000;
export const HELLO_ID = 'hello';

export type UserId = 'artem' | 'rada';
export const USER_IDS: UserId[] = ['artem', 'rada'];

export const DEFAULT_USERS: Record<UserId, { name: string; gen: string; color: string }> = {
  artem: { name: 'Артём', gen: 'Артёма', color: '#b5421a' },
  rada: { name: 'Рада', gen: 'Рады', color: '#5a2391' },
};

export const BOARD_TITLE_DEFAULT = 'Бакет-лист';
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
