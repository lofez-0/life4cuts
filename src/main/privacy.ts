// 로그에 남길 때 개인 정보를 가리는 함수 (로그는 문제를 물어볼 때 남에게 보여주기 쉽다)

/** "someone@gmail.com" → "so***@gmail.com". 이메일 모양이 아니면 그대로 둔다 */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return '(이메일 모름)'
  const at = email.lastIndexOf('@')
  if (at < 1) return email
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`
}
