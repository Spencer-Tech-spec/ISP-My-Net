"use client";

import React, { useState, useEffect } from "react";
import {
    Download,
    Search,
    CheckCircle2,
    Clock,
    AlertCircle,
    RefreshCw,
    CreditCard,
    Plus,
    X,
} from "lucide-react";
import { createClient } from "@/lib/supabase";
import { getClientTenantContext } from "@/utils/tenant";

interface LedgerEntry {
    id: string;
    subscriber: string;
    phone: string;
    receipt: string;
    method: "M-Pesa" | "Voucher" | "Cash";
    type: "Hotspot" | "PPPoE";
    reconciled: boolean;
    payout: "Direct" | "Platform";
    amount: number;
    status: "completed" | "pending" | "failed";
    created_at: string;
}

export default function PaymentsPage() {
    const [activeTab, setActiveTab] = useState<"all" | "completed" | "mobile" | "voucher" | "pending" | "failed">("all");
    const [entries, setEntries] = useState<LedgerEntry[]>([]);
    const [searchTerm, setSearchTerm] = useState("");
    const [loading, setLoading] = useState(true);
    const [showRecordModal, setShowRecordModal] = useState(false);
    const [recordForm, setRecordForm] = useState({
        phone: "",
        amount: "",
        receipt: "",
        method: "M-Pesa" as "M-Pesa" | "Voucher" | "Cash",
        type: "Hotspot" as "Hotspot" | "PPPoE",
    });
    const [savingRecord, setSavingRecord] = useState(false);
    const supabase = createClient();

    const fetchTransactions = async () => {
        setLoading(true);
        try {
            const { isSuperAdmin, ispId } = await getClientTenantContext(supabase);

            // 1. Mobile Money transactions
            let txQuery = supabase
                .from("mpesa_transactions")
                .select("*")
                .order("created_at", { ascending: false })
                .limit(300);
            if (!isSuperAdmin && ispId) {
                txQuery = txQuery.eq("isp_id", ispId);
            }
            const { data: txData } = await txQuery;

            // 2. Voucher / Cash redemptions (from hotspot_vouchers)
            let vQuery = supabase
                .from("hotspot_vouchers")
                .select("*")
                .order("created_at", { ascending: false })
                .limit(200);
            if (!isSuperAdmin && ispId) {
                vQuery = vQuery.eq("isp_id", ispId);
            }
            const { data: vData } = await vQuery;

            const txEntries: LedgerEntry[] = (txData || []).map((tx: any) => {
                const st = String(tx.status || "").toLowerCase();
                const normalizedStatus: "completed" | "pending" | "failed" =
                    st === "completed" ? "completed" : st === "failed" ? "failed" : "pending";
                const desc = String(tx.result_desc || tx.account_reference || "").toUpperCase();
                const isPPPoE = desc.includes("PPPOE");
                return {
                    id: `TX-${tx.id}`,
                    subscriber: tx.customer_name || tx.account_reference || tx.phone_number || "Subscriber",
                    phone: tx.phone_number || "—",
                    receipt: tx.mpesa_receipt_number || tx.checkout_request_id || `TX-${tx.id}`,
                    method: desc.includes("CASH") ? "Cash" : "M-Pesa",
                    type: isPPPoE ? "PPPoE" : "Hotspot",
                    reconciled: normalizedStatus === "completed",
                    payout: "Direct",
                    amount: Number(tx.amount) || 0,
                    status: normalizedStatus,
                    created_at: tx.created_at,
                };
            });

            // Include standalone vouchers that weren't already logged as M-Pesa STK transactions
            const txReceipts = new Set(txEntries.map((e) => e.receipt));
            const voucherEntries: LedgerEntry[] = (vData || [])
                .filter((v: any) => v.code && !txReceipts.has(v.code) && Number(v.price || 0) > 0 && !v.mpesa_receipt)
                .map((v: any) => ({
                    id: `V-${v.id}`,
                    subscriber: v.customer_name || v.code,
                    phone: v.phone_number || "—",
                    receipt: v.code,
                    method: "Voucher",
                    type: "Hotspot",
                    reconciled: true,
                    payout: "Direct",
                    amount: Number(v.price) || 0,
                    status: "completed",
                    created_at: v.created_at,
                }));

            const combined = [...txEntries, ...voucherEntries].sort(
                (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
            );
            setEntries(combined);
        } catch (err) {
            console.error("Transactions fetch exception:", err);
            setEntries([]);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchTransactions();
    }, []);

    const handleRecordPayment = async (e: React.FormEvent) => {
        e.preventDefault();
        setSavingRecord(true);
        try {
            const { ispId } = await getClientTenantContext(supabase);
            const payload: any = {
                phone_number: recordForm.phone.trim(),
                amount: Number(recordForm.amount) || 0,
                mpesa_receipt_number: recordForm.receipt.trim() || `MAN-${Date.now().toString().slice(-6)}`,
                status: "COMPLETED",
                result_desc: `${recordForm.method}|${recordForm.type}|Manual Entry`,
            };
            if (ispId) payload.isp_id = ispId;

            const { error } = await supabase.from("mpesa_transactions").insert(payload);
            if (error) throw error;
            setShowRecordModal(false);
            setRecordForm({ phone: "", amount: "", receipt: "", method: "M-Pesa", type: "Hotspot" });
            await fetchTransactions();
        } catch (err: any) {
            alert(err.message || "Could not record payment");
        } finally {
            setSavingRecord(false);
        }
    };

    // Live statistics
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const monthPrefix = now.toISOString().slice(0, 7);

    const completed = entries.filter((e) => e.status === "completed");
    const todayTotal = completed
        .filter((e) => String(e.created_at || "").startsWith(todayStr))
        .reduce((s, e) => s + e.amount, 0);

    const monthCompleted = completed.filter((e) => String(e.created_at || "").startsWith(monthPrefix));
    const thisMonthTotal = monthCompleted.reduce((s, e) => s + e.amount, 0);
    const mobileMoneyMonth = monthCompleted
        .filter((e) => e.method === "M-Pesa")
        .reduce((s, e) => s + e.amount, 0);
    const voucherMonth = monthCompleted
        .filter((e) => e.method === "Voucher")
        .reduce((s, e) => s + e.amount, 0);

    const totalReceivedAllTime = completed.reduce((s, e) => s + e.amount, 0);
    const platformFee3Pct = totalReceivedAllTime * 0.03;
    const netIspEarnings = totalReceivedAllTime - platformFee3Pct;

    const filteredEntries = entries.filter((e) => {
        if (activeTab === "completed" && e.status !== "completed") return false;
        if (activeTab === "pending" && e.status !== "pending") return false;
        if (activeTab === "failed" && e.status !== "failed") return false;
        if (activeTab === "mobile" && e.method !== "M-Pesa") return false;
        if (activeTab === "voucher" && e.method !== "Voucher") return false;

        if (!searchTerm.trim()) return true;
        const q = searchTerm.toLowerCase();
        return (
            e.subscriber.toLowerCase().includes(q) ||
            e.phone.toLowerCase().includes(q) ||
            e.receipt.toLowerCase().includes(q)
        );
    });

    return (
        <div className="space-y-6 animate-in fade-in duration-500 font-sans pb-10">
            {/* Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">Payments ledger.</h2>
                    <p className="text-slate-500 text-xs mt-0.5">
                        Track today&apos;s collections, monthly totals, Mobile Money, and Voucher payments.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={fetchTransactions}
                        className="p-2.5 bg-white border border-slate-200 text-slate-600 rounded-xl hover:bg-slate-50 transition"
                        title="Refresh"
                    >
                        <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
                    </button>
                    <button
                        onClick={() => {
                            if (entries.length === 0) return alert("No transactions to export.");
                            const csv =
                                "data:text/csv;charset=utf-8," +
                                ["Subscriber,Phone,Receipt,Method,Type,Amount,Status,Date"].join(",") +
                                "\n" +
                                entries
                                    .map((e) => `"${e.subscriber}","${e.phone}","${e.receipt}",${e.method},${e.type},${e.amount},${e.status},${e.created_at}`)
                                    .join("\n");
                            const link = document.createElement("a");
                            link.setAttribute("href", encodeURI(csv));
                            link.setAttribute("download", `payments_ledger_${todayStr}.csv`);
                            document.body.appendChild(link);
                            link.click();
                            document.body.removeChild(link);
                        }}
                        className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 rounded-xl font-bold text-xs hover:bg-slate-50 transition"
                    >
                        <Download size={15} /> Export
                    </button>
                    <button
                        onClick={() => setShowRecordModal(true)}
                        className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 text-white rounded-xl font-bold text-xs hover:bg-blue-700 transition shadow-sm"
                    >
                        <Plus size={15} /> Record payment
                    </button>
                </div>
            </div>

            {/* 4-KPI Strip (Today / This Month / Mobile Money / Voucher) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 bg-white rounded-2xl border border-slate-200 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 shadow-xs">
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">TODAY</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">Ksh {todayTotal.toLocaleString()}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">confirmed only</p>
                </div>
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">THIS MONTH</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">Ksh {thisMonthTotal.toLocaleString()}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">since 1st of month</p>
                </div>
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">MOBILE MONEY</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">Ksh {mobileMoneyMonth.toLocaleString()}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">this month</p>
                </div>
                <div className="p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">VOUCHER</p>
                    <p className="text-2xl font-black text-slate-900 mt-1">Ksh {voucherMonth.toLocaleString()}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">this month</p>
                </div>
            </div>

            {/* Revenue Received vs Platform Commission (3%) Breakdown */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">NET RECEIVED &amp; PLATFORM SETTLEMENT (3%)</p>
                        <p className="text-xs text-slate-500">Total customer payments received vs 3% platform service fee due</p>
                    </div>
                    <div className="text-right">
                        <span className="text-sm font-black text-blue-600">
                            Ksh {netIspEarnings.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                        </span>
                        <span className="text-xs text-slate-500 ml-1">net kept</span>
                    </div>
                </div>
                <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden flex">
                    <div className="bg-slate-900 h-full" style={{ width: "3%" }} />
                    <div className="bg-blue-600 h-full" style={{ width: "97%" }} />
                </div>
                <div className="flex flex-wrap items-center justify-between text-xs font-semibold">
                    <span className="flex items-center gap-1.5 text-slate-700">
                        <span className="w-2 h-2 rounded-full bg-slate-900" />
                        Amount to Pay Platform (3%): <strong className="text-slate-900">Ksh {platformFee3Pct.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                    </span>
                    <span className="flex items-center gap-1.5 text-slate-700">
                        <span className="w-2 h-2 rounded-full bg-blue-600" />
                        Total Received: <strong className="text-slate-900">Ksh {totalReceivedAllTime.toLocaleString()}</strong>
                    </span>
                </div>
            </div>

            {/* Filter Pills & Search */}
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-full border border-slate-200 w-fit">
                    {([
                        { id: "all", label: "All" },
                        { id: "completed", label: "Confirmed" },
                        { id: "mobile", label: "Mobile Money" },
                        { id: "voucher", label: "Voucher" },
                        { id: "pending", label: "Pending" },
                        { id: "failed", label: "Failed" },
                    ] as const).map((t) => (
                        <button
                            key={t.id}
                            onClick={() => setActiveTab(t.id)}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                                activeTab === t.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
                            }`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>
                <div className="relative w-full lg:w-80">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                    <input
                        type="text"
                        placeholder="Receipt, phone, user, account #..."
                        className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-full text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
            </div>

            {/* Clean Ledger Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-slate-50/70 text-slate-400 text-[11px] uppercase tracking-wider font-bold border-b border-slate-100">
                            <tr>
                                <th className="px-5 py-3.5">Subscriber</th>
                                <th className="px-5 py-3.5">Receipt</th>
                                <th className="px-5 py-3.5">Method</th>
                                <th className="px-5 py-3.5">Type</th>
                                <th className="px-5 py-3.5">Reconciled</th>
                                <th className="px-5 py-3.5">Payout</th>
                                <th className="px-5 py-3.5">Amount</th>
                                <th className="px-5 py-3.5 text-right">Date</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                            {loading ? (
                                <tr>
                                    <td colSpan={8} className="py-12 text-center text-slate-400 font-bold">
                                        Loading ledger...
                                    </td>
                                </tr>
                            ) : filteredEntries.length > 0 ? (
                                filteredEntries.map((e) => (
                                    <tr key={e.id} className="hover:bg-slate-50/70 transition-colors">
                                        <td className="px-5 py-3">
                                            <p className="font-bold text-slate-900">{e.subscriber}</p>
                                            <p className="text-[11px] text-slate-400">{e.phone}</p>
                                        </td>
                                        <td className="px-5 py-3 font-mono font-semibold text-blue-600">
                                            {e.receipt}
                                        </td>
                                        <td className="px-5 py-3 font-medium text-slate-700">{e.method}</td>
                                        <td className="px-5 py-3 text-slate-600">{e.type}</td>
                                        <td className="px-5 py-3">
                                            {e.status === "completed" ? (
                                                <CheckCircle2 size={15} className="text-blue-600" />
                                            ) : e.status === "pending" ? (
                                                <Clock size={15} className="text-amber-500" />
                                            ) : (
                                                <AlertCircle size={15} className="text-rose-500" />
                                            )}
                                        </td>
                                        <td className="px-5 py-3 text-slate-600">{e.payout}</td>
                                        <td className="px-5 py-3 font-black text-slate-900">
                                            Ksh {e.amount.toLocaleString()}
                                        </td>
                                        <td className="px-5 py-3 text-right text-slate-500">
                                            {e.created_at
                                                ? new Date(e.created_at).toLocaleString("en-GB", {
                                                      day: "numeric",
                                                      month: "short",
                                                      hour: "2-digit",
                                                      minute: "2-digit",
                                                  })
                                                : "—"}
                                        </td>
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan={8} className="py-16 text-center text-slate-400">
                                        <CreditCard className="w-9 h-9 mx-auto text-slate-300 mb-2" />
                                        <p className="font-bold text-slate-600">No payments found</p>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Record Manual Payment Modal */}
            {showRecordModal && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
                    <form onSubmit={handleRecordPayment} className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                            <h3 className="text-base font-black text-slate-900">Record Manual Payment</h3>
                            <button type="button" onClick={() => setShowRecordModal(false)} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
                        </div>
                        <div className="space-y-3 text-xs">
                            <div>
                                <label className="font-bold text-slate-600">Phone Number *</label>
                                <input
                                    required
                                    placeholder="0712345678"
                                    value={recordForm.phone}
                                    onChange={(e) => setRecordForm({ ...recordForm, phone: e.target.value })}
                                    className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="font-bold text-slate-600">Amount (Ksh) *</label>
                                    <input
                                        type="number"
                                        required
                                        min="1"
                                        value={recordForm.amount}
                                        onChange={(e) => setRecordForm({ ...recordForm, amount: e.target.value })}
                                        className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-bold"
                                    />
                                </div>
                                <div>
                                    <label className="font-bold text-slate-600">Receipt Code</label>
                                    <input
                                        placeholder="Optional M-Pesa code"
                                        value={recordForm.receipt}
                                        onChange={(e) => setRecordForm({ ...recordForm, receipt: e.target.value })}
                                        className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono"
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="font-bold text-slate-600">Method</label>
                                    <select
                                        value={recordForm.method}
                                        onChange={(e) => setRecordForm({ ...recordForm, method: e.target.value as any })}
                                        className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold"
                                    >
                                        <option value="M-Pesa">M-Pesa</option>
                                        <option value="Cash">Cash</option>
                                        <option value="Voucher">Voucher</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="font-bold text-slate-600">Service Type</label>
                                    <select
                                        value={recordForm.type}
                                        onChange={(e) => setRecordForm({ ...recordForm, type: e.target.value as any })}
                                        className="mt-1 w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold"
                                    >
                                        <option value="Hotspot">Hotspot</option>
                                        <option value="PPPoE">PPPoE</option>
                                    </select>
                                </div>
                            </div>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <button type="button" onClick={() => setShowRecordModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold">Cancel</button>
                            <button type="submit" disabled={savingRecord} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">
                                {savingRecord ? "Saving..." : "Save Payment"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
