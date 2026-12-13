function getXsrfToken(): string | undefined {
  if (typeof document === "undefined") return undefined;
  const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

function send(
  path: string,
  options: RequestInit | undefined,
  xsrfToken: string | undefined
): Promise<Response> {
  return fetch(path, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(xsrfToken && { "X-XSRF-TOKEN": xsrfToken }),
      ...options?.headers,
    },
  });
}

async function request(path: string, options?: RequestInit): Promise<Response> {
  const xsrfToken = getXsrfToken();
  let res = await send(path, options, xsrfToken);

  // 백엔드는 CSRF 토큰 쿠키를 첫 변경 요청을 거부(403)하면서 처음 내려준다.
  // 거부와 함께 토큰이 새로 발급된 경우에만 한 번 다시 보낸다.
  // (CSRF 검사에서 막힌 요청은 서버 로직에 도달하지 않았으므로 중복 실행되지 않는다)
  if (res.status === 403) {
    const issuedToken = getXsrfToken();
    if (issuedToken && issuedToken !== xsrfToken) {
      res = await send(path, options, issuedToken);
    }
  }

  if (res.status === 401) {
    if (typeof window !== "undefined") {
      window.location.href = "/login";
    }
    throw new Error("Unauthorized");
  }

  return res;
}

export const api = {
  login: (body: { loginId: string; password: string }) =>
    request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  logout: () => request("/api/admin/logout", { method: "POST" }),

  getAdmins: () => request("/api/admins"),

  createAdmin: (body: { loginId: string; password: string; name: string }) =>
    request("/api/admins", { method: "POST", body: JSON.stringify(body) }),

  deleteAdmin: (id: number) =>
    request(`/api/admins/${id}`, { method: "DELETE" }),

  getStamps: (params: Record<string, string>) =>
    request("/api/stamps?" + new URLSearchParams(params)),

  giveStamp: (stampId: number, stampKind: "FOOD" | "EXTRA") =>
    request(`/api/stamps/${stampId}/give`, {
      method: "POST",
      body: JSON.stringify({ stampKind }),
    }),

  getMemberStamps: (params: Record<string, string>) =>
    request("/api/member/stamps?" + new URLSearchParams(params)),

  getMemberVacationStamps: (params: { name: string; studentNum: string }) =>
    request("/api/member/vacation-stamps?" + new URLSearchParams(params)),

  deleteStamp: (stampId: number, stampKind: "FOOD" | "EXTRA") =>
    request(`/api/stamps/${stampId}/revoke`, {
      method: "POST",
      body: JSON.stringify({ stampKind }),
    }),

  changePassword: (body: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) =>
    request("/api/admin/password", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  registerMembers: (body: {
    members: {
      name: string;
      studentNum: string;
      joinedYear: number;
      joinedSemester: number;
    }[];
    currentYear: number;
    currentSemester: number;
  }) => request("/api/members", { method: "POST", body: JSON.stringify(body) }),

  createStamps: (year: number, semester: number) =>
    request(`/api/stamps?year=${year}&semester=${semester}`, { method: "POST" }),

  // ── 방학 봉사 ──────────────────────────────────────────────────────────────

  getVacations: () => request("/api/vacations"),

  createVacation: (body: {
    year: number;
    season: "SUMMER" | "WINTER";
    maxStamp: number;
  }) => request("/api/vacations", { method: "POST", body: JSON.stringify(body) }),

  getVacationStamps: (vacationId: number) =>
    request(`/api/vacations/${vacationId}/stamps`),

  addVacationParticipants: (vacationId: number, memberIds: number[]) =>
    request(`/api/vacations/${vacationId}/stamps`, {
      method: "POST",
      body: JSON.stringify({ memberIds }),
    }),

  giveVacationStamp: (vacationStampId: number) =>
    request(`/api/vacation-stamps/${vacationStampId}/give`, { method: "POST" }),

  revokeVacationStamp: (vacationStampId: number) =>
    request(`/api/vacation-stamps/${vacationStampId}/revoke`, {
      method: "POST",
    }),
};
