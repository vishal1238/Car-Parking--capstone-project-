export default function Field({ label, ...props }) {
  return (
    <label className="block text-sm font-medium text-slate-300">
      {label}
      <input
        {...props}
        className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/10"
      />
    </label>
  );
}
