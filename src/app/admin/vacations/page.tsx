"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { api } from "@/lib/api";

type Season = "SUMMER" | "WINTER";

interface Vacation {
  id: number;
  year: number;
  season: Season;
  maxStamp: number;
}

interface VacationStamp {
  vacationStampId: number;
  memberId: number;
  memberName: string;
  studentNum: string;
  stampNum: number;
}

/** 부원 검색 결과 (학기 스탬프판 검색 API에서 부원 단위로 추린 것) */
interface MemberCandidate {
  memberId: number;
  memberName: string;
  studentNum: string;
}

const SEASON_LABEL: Record<Season, string> = {
  SUMMER: "하계",
  WINTER: "동계",
};

function vacationLabel(v: Vacation) {
  return `${v.year}년 ${SEASON_LABEL[v.season]}방학`;
}

export default function VacationsPage() {
  // 방학 회차
  const [vacations, setVacations] = useState<Vacation[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [vacationForm, setVacationForm] = useState({
    year: String(new Date().getFullYear()),
    season: "SUMMER" as Season,
    maxStamp: "",
  });
  const [vacationError, setVacationError] = useState("");
  const [creating, setCreating] = useState(false);

  // 선택한 회차의 방학 스탬프판
  const [boards, setBoards] = useState<VacationStamp[]>([]);
  const [boardsLoading, setBoardsLoading] = useState(false);
  const [boardError, setBoardError] = useState("");
  // 요청이 끝나기 전에 다시 누르지 못하게 막는다.
  // state는 다음 렌더에야 반영되므로, 같은 순간의 연속 클릭은 ref로 막는다.
  const [busyBoardId, setBusyBoardId] = useState<number | null>(null);
  const stampRequestInFlight = useRef(false);

  // 참여자 추가
  const [searchName, setSearchName] = useState("");
  const [candidates, setCandidates] = useState<MemberCandidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [addError, setAddError] = useState("");
  const [addingMemberId, setAddingMemberId] = useState<number | null>(null);
  const addRequestInFlight = useRef(false);

  const selected = vacations.find((v) => v.id === selectedId) ?? null;

  useEffect(() => {
    let ignore = false;
    async function load() {
      try {
        const res = await api.getVacations();
        if (!res.ok || ignore) return;
        const data: Vacation[] = await res.json();
        if (ignore) return;
        setVacations(data);
        if (data.length > 0) setSelectedId(data[0].id);
      } catch {
        // 401은 api.ts에서 로그인 화면으로 보낸다
      }
    }
    load();
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    if (selectedId === null) return;
    let ignore = false;
    async function load(vacationId: number) {
      setBoardsLoading(true);
      setBoardError("");
      try {
        const res = await api.getVacationStamps(vacationId);
        if (ignore) return;
        if (!res.ok) {
          setBoardError("조회 중 오류가 발생했습니다.");
          return;
        }
        const data: VacationStamp[] = await res.json();
        if (!ignore) setBoards(data);
      } catch {
        if (!ignore) setBoardError("조회 중 오류가 발생했습니다.");
      } finally {
        if (!ignore) setBoardsLoading(false);
      }
    }
    load(selectedId);
    return () => {
      ignore = true;
    };
  }, [selectedId]);

  function selectVacation(id: number) {
    if (id === selectedId) return;
    setSelectedId(id);
    setBoards([]);
    setCandidates(null);
    setSearchName("");
    setAddError("");
    setVacationError("");
  }

  async function handleCreateVacation(e: React.FormEvent) {
    e.preventDefault();
    setVacationError("");
    setCreating(true);
    try {
      const res = await api.createVacation({
        year: Number(vacationForm.year),
        season: vacationForm.season,
        maxStamp: Number(vacationForm.maxStamp),
      });
      if (res.status === 400 || res.status === 409) {
        const msg = await res.text();
        setVacationError(msg || "입력값을 확인해주세요.");
        return;
      }
      if (!res.ok) {
        setVacationError("방학 회차 생성 중 오류가 발생했습니다.");
        return;
      }
      const created: Vacation = await res.json();
      setVacations((prev) => [created, ...prev]);
      setVacationForm((v) => ({ ...v, maxStamp: "" }));
      selectVacation(created.id);
    } catch {
      setVacationError("방학 회차 생성 중 오류가 발생했습니다.");
    } finally {
      setCreating(false);
    }
  }

  async function handleSearchMembers(e: React.FormEvent) {
    e.preventDefault();
    if (!searchName.trim()) {
      setAddError("이름을 입력해주세요.");
      return;
    }
    setAddError("");
    setSearching(true);
    try {
      // 부원 검색 전용 API가 없어 학기 스탬프판 검색을 쓴다.
      // 한 사람이 학기 수만큼 여러 줄로 오므로 부원 단위로 추린다.
      const res = await api.getStamps({ name: searchName.trim() });
      if (!res.ok) {
        setAddError("검색 중 오류가 발생했습니다.");
        return;
      }
      const data: MemberCandidate[] = await res.json();
      const byMember = new Map<number, MemberCandidate>();
      data.forEach((d) => {
        if (!byMember.has(d.memberId)) {
          byMember.set(d.memberId, {
            memberId: d.memberId,
            memberName: d.memberName,
            studentNum: d.studentNum,
          });
        }
      });
      setCandidates([...byMember.values()]);
    } catch {
      setAddError("검색 중 오류가 발생했습니다.");
    } finally {
      setSearching(false);
    }
  }

  async function handleAddParticipant(candidate: MemberCandidate) {
    if (selectedId === null || addRequestInFlight.current) return;
    addRequestInFlight.current = true;
    setAddError("");
    setAddingMemberId(candidate.memberId);
    try {
      const res = await api.addVacationParticipants(selectedId, [
        candidate.memberId,
      ]);
      if (res.status === 400 || res.status === 409) {
        const msg = await res.text();
        setAddError(msg || "추가할 수 없습니다.");
        return;
      }
      if (!res.ok) {
        setAddError("참여자 추가 중 오류가 발생했습니다.");
        return;
      }
      const listRes = await api.getVacationStamps(selectedId);
      if (listRes.ok) {
        const data: VacationStamp[] = await listRes.json();
        setBoards(data);
      }
    } catch {
      setAddError("참여자 추가 중 오류가 발생했습니다.");
    } finally {
      addRequestInFlight.current = false;
      setAddingMemberId(null);
    }
  }

  async function handleChangeStamp(
    board: VacationStamp,
    action: "give" | "revoke"
  ) {
    if (stampRequestInFlight.current) return;
    stampRequestInFlight.current = true;
    setBoardError("");
    setBusyBoardId(board.vacationStampId);
    try {
      const res =
        action === "give"
          ? await api.giveVacationStamp(board.vacationStampId)
          : await api.revokeVacationStamp(board.vacationStampId);
      if (res.status === 400 || res.status === 409) {
        const msg = await res.text();
        setBoardError(msg || "처리할 수 없습니다.");
        return;
      }
      if (!res.ok) {
        setBoardError("처리 중 오류가 발생했습니다.");
        return;
      }
      const updated: VacationStamp = await res.json();
      setBoards((prev) =>
        prev.map((b) =>
          b.vacationStampId === updated.vacationStampId ? updated : b
        )
      );
    } catch {
      setBoardError("처리 중 오류가 발생했습니다.");
    } finally {
      stampRequestInFlight.current = false;
      setBusyBoardId(null);
    }
  }

  const participantIds = new Set(boards.map((b) => b.memberId));

  const inputCls =
    "border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition bg-white";
  const thCls =
    "px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wide";

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-10">
      <div className="max-w-5xl mx-auto">
        {/* 헤더 */}
        <div className="flex items-center gap-3 mb-8">
          <Link
            href="/admin"
            className="text-gray-400 hover:text-gray-600 transition text-lg leading-none"
          >
            ←
          </Link>
          <div>
            <h1 className="text-xl font-bold text-gray-900">방학 봉사</h1>
            <p className="text-sm text-gray-500 mt-0.5">
              방학 회차를 만들고 참여자의 스탬프를 관리합니다
            </p>
          </div>
        </div>

        {/* 방학 회차 */}
        <section className="mb-6">
          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-900">방학 회차</h2>
            </div>

            <div className="px-6 py-4 border-b border-gray-100 bg-gray-50">
              <form
                onSubmit={handleCreateVacation}
                className="flex gap-2 flex-wrap"
              >
                <input
                  type="number"
                  placeholder="연도"
                  value={vacationForm.year}
                  onChange={(e) =>
                    setVacationForm((v) => ({ ...v, year: e.target.value }))
                  }
                  required
                  className={inputCls + " w-24"}
                />
                <select
                  value={vacationForm.season}
                  onChange={(e) =>
                    setVacationForm((v) => ({
                      ...v,
                      season: e.target.value as Season,
                    }))
                  }
                  className={inputCls}
                >
                  <option value="SUMMER">하계방학</option>
                  <option value="WINTER">동계방학</option>
                </select>
                <input
                  type="number"
                  min={1}
                  placeholder="최대 스탬프 수"
                  value={vacationForm.maxStamp}
                  onChange={(e) =>
                    setVacationForm((v) => ({ ...v, maxStamp: e.target.value }))
                  }
                  required
                  className={inputCls + " w-36"}
                />
                <button
                  type="submit"
                  disabled={creating}
                  className="bg-gray-900 text-white px-4 py-1.5 rounded-lg text-sm hover:bg-gray-700 disabled:opacity-50 transition"
                >
                  {creating ? "생성 중..." : "회차 생성"}
                </button>
              </form>
              {vacationError && (
                <p className="text-red-500 text-xs mt-2">{vacationError}</p>
              )}
            </div>

            {vacations.length > 0 ? (
              <div className="px-6 py-4 flex gap-2 flex-wrap">
                {vacations.map((v) => (
                  <button
                    key={v.id}
                    onClick={() => selectVacation(v.id)}
                    className={`text-sm px-3 py-1.5 rounded-lg border transition ${
                      v.id === selectedId
                        ? "bg-gray-900 text-white border-gray-900"
                        : "text-gray-700 border-gray-200 hover:bg-gray-50"
                    }`}
                  >
                    {vacationLabel(v)}
                    <span
                      className={`ml-2 text-xs ${
                        v.id === selectedId ? "text-gray-300" : "text-gray-400"
                      }`}
                    >
                      최대 {v.maxStamp}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-gray-400 text-sm text-center py-8">
                등록된 방학 회차가 없습니다. 위에서 회차를 먼저 만들어주세요.
              </p>
            )}
          </div>
        </section>

        {selected && (
          <>
            {/* 참여자 추가 */}
            <section className="mb-6">
              <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100">
                  <h2 className="text-sm font-semibold text-gray-900">
                    참여자 추가
                    <span className="ml-2 text-xs font-normal text-gray-400">
                      {vacationLabel(selected)}
                    </span>
                  </h2>
                </div>

                <div className="px-6 py-4 bg-gray-50">
                  <form
                    onSubmit={handleSearchMembers}
                    className="flex gap-2 flex-wrap"
                  >
                    <input
                      type="text"
                      placeholder="이름 검색"
                      value={searchName}
                      onChange={(e) => setSearchName(e.target.value)}
                      className={inputCls + " flex-1 min-w-28"}
                    />
                    <button
                      type="submit"
                      disabled={searching}
                      className="bg-gray-900 text-white px-4 py-1.5 rounded-lg text-sm hover:bg-gray-700 disabled:opacity-50 transition"
                    >
                      {searching ? "검색 중..." : "검색"}
                    </button>
                    <Link
                      href="/admin/members/new"
                      className="text-sm text-gray-700 border border-gray-300 px-3 py-1.5 rounded-lg hover:bg-white transition"
                    >
                      새 사람 등록
                    </Link>
                  </form>
                  <p className="text-xs text-gray-400 mt-2">
                    등록된 사람만 검색됩니다. 처음 오는 봉사자는 먼저 등록한 뒤
                    추가해주세요.
                  </p>
                  {addError && (
                    <p className="text-red-500 text-xs mt-2">{addError}</p>
                  )}
                </div>

                {candidates !== null &&
                  (candidates.length > 0 ? (
                    <table className="w-full text-sm border-t border-gray-100">
                      <tbody className="divide-y divide-gray-50">
                        {candidates.map((c) => {
                          const already = participantIds.has(c.memberId);
                          return (
                            <tr key={c.memberId}>
                              <td className="px-6 py-3 font-medium text-gray-900">
                                {c.memberName}
                              </td>
                              <td className="px-6 py-3 text-gray-500">
                                {c.studentNum}
                              </td>
                              <td className="px-6 py-3 text-right">
                                {already ? (
                                  <span className="text-xs text-gray-400">
                                    추가됨
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => handleAddParticipant(c)}
                                    disabled={addingMemberId !== null}
                                    className="px-3 py-1 text-xs border border-gray-200 rounded-lg hover:bg-gray-100 disabled:opacity-50 transition text-gray-700"
                                  >
                                    {addingMemberId === c.memberId
                                      ? "추가 중..."
                                      : "추가"}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <p className="text-gray-400 text-sm text-center py-8 border-t border-gray-100">
                      검색 결과가 없습니다.
                    </p>
                  ))}
              </div>
            </section>

            {/* 방학 스탬프 목록 */}
            <section>
              <div className="bg-white rounded-2xl shadow-sm ring-1 ring-gray-100 overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100">
                  <h2 className="text-sm font-semibold text-gray-900">
                    방학 스탬프 목록
                    <span className="ml-2 text-xs font-normal text-gray-400">
                      {vacationLabel(selected)} · {boards.length}명
                    </span>
                  </h2>
                  {boardError && (
                    <p className="text-red-500 text-xs mt-2">{boardError}</p>
                  )}
                </div>

                {boards.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100">
                          <th className={thCls + " text-left"}>이름</th>
                          <th className={thCls + " text-left"}>학번</th>
                          <th className={thCls + " text-right"}>스탬프</th>
                          <th className={thCls + " text-center"}>추가</th>
                          <th className={thCls + " text-center"}>삭제</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {boards.map((b) => (
                          <tr
                            key={b.vacationStampId}
                            className="hover:bg-gray-50 transition"
                          >
                            <td className="px-4 py-3 font-medium text-gray-900">
                              {b.memberName}
                            </td>
                            <td className="px-4 py-3 text-gray-500">
                              {b.studentNum}
                            </td>
                            <td className="px-4 py-3 text-right font-medium text-gray-900 tabular-nums">
                              {b.stampNum}
                              <span className="text-gray-400 font-normal">
                                {" "}
                                / {selected.maxStamp}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <button
                                onClick={() => handleChangeStamp(b, "give")}
                                disabled={busyBoardId !== null}
                                className="px-2 py-1 text-xs border border-gray-200 rounded-lg hover:bg-gray-100 disabled:opacity-50 transition whitespace-nowrap text-gray-700"
                              >
                                +1
                              </button>
                            </td>
                            <td className="px-3 py-3 text-center">
                              <button
                                onClick={() => handleChangeStamp(b, "revoke")}
                                disabled={busyBoardId !== null}
                                className="px-2 py-1 text-xs border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50 transition whitespace-nowrap text-red-500"
                              >
                                -1
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-gray-400 text-sm text-center py-12">
                    {boardsLoading
                      ? "조회 중..."
                      : "아직 참여자가 없습니다. 위에서 참여자를 추가해주세요."}
                  </p>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
