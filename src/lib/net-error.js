/**
 * 把浏览器的网络错误翻译成可操作的原因。
 * 浏览器出于安全考虑只给 "Failed to fetch" / "NetworkError"，不区分证书、跨域还是不可达，
 * 所以这里按最可能的顺序列出原因，而不是假装知道是哪一个。
 */
import { t } from '../i18n/index.js';

/** 返回建议列表（可能为空）。 */
export function explainNetworkError(message) {
    const m = String(message || '');
    const hints = [];
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) {
        hints.push(t('rs.net.intro'));
        hints.push(t('rs.net.cert'));
        hints.push(t('rs.net.cors'));
        hints.push(t('rs.net.unreachable'));
    }
    if (/aborted|超时|timed out/i.test(m)) hints.push(t('rs.net.timeout'));
    if (/HTTP 404/i.test(m)) hints.push(t('rs.net.notFound'));
    if (/HTTP 5\d\d/i.test(m)) hints.push(t('rs.net.serverError'));
    return hints;
}

/** 一句话版本，用于标题行。 */
export function summarizeNetworkError(message) {
    const m = String(message || '');
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(m)) {
        return t('rs.net.summary');
    }
    return m;
}
