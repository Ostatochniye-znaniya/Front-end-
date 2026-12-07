import { normalizeRoleSlug } from './userCookie';
import { getUserData } from './getUserData';
import { isAuthenticated } from '@/api/client';

export interface UserStatusResponse {
    status: string;
    verbose: string;
}

const statusMap: Record<string, string> = {
    'student': 'Студент',
    'teacher': 'Преподаватель',
    'admin': 'Администратор',
    'lpr': 'Лицо, принимающее решения',
    'hod': 'Заведующий кафедрой',
    'rod': 'Руководитель факультета / института',
    'department_responsible': 'Ответственный за подразделение',
    'guest': 'Гость',
};


export async function getUserStatus(): Promise<UserStatusResponse> {
    if (typeof window !== 'undefined') {
        const hasSession = isAuthenticated();
        if (!hasSession) {
            throw new Error('Пользователь не авторизован');
        }
    }

    try {
        const userData = await getUserData();
        const rawRole = (
            userData.roles?.[0] ||
            userData.role ||
            userData.status ||
            ''
        ).toString().trim().toLowerCase();

        const mappedStatus = normalizeRoleSlug(rawRole);
        if (mappedStatus !== 'unknown') {
            return {
                status: mappedStatus,
                verbose: statusMap[mappedStatus] || userData.status || mappedStatus,
            };
        }

        if (userData.status) {
            return {
                status: 'teacher',
                verbose: userData.status,
            };
        }
    } catch {
        // Fallback если сервер недоступен или пользователь не авторизован
    }

    return { status: 'guest', verbose: statusMap['guest'] };
}
