import { AlertTriangle, Trash2, Info, AlertCircle } from 'lucide-react';

export default function ConfirmDialog({ 
  isOpen = true,
  title = 'Confirmation',
  message, 
  type = 'warning',
  confirmText = 'Confirmer',
  cancelText = 'Annuler',
  onConfirm, 
  onCancel 
}) {
  if (!isOpen) return null;

  const getIcon = () => {
    switch (type) {
      case 'danger':
        return <Trash2 className="w-6 h-6 text-rouge" />;
      case 'warning':
        return <AlertTriangle className="w-6 h-6 text-rouge-600" />;
      case 'info':
        return <Info className="w-6 h-6 text-blue-600" />;
      default:
        return <AlertCircle className="w-6 h-6 text-bleu" />;
    }
  };

  const getIconBg = () => {
    switch (type) {
      case 'danger':
        return 'bg-rouge/10';
      case 'warning':
        return 'bg-rouge-100';
      case 'info':
        return 'bg-blue-100';
      default:
        return 'bg-bleu/10';
    }
  };

  const getConfirmButtonStyle = () => {
    switch (type) {
      case 'danger':
        return 'bg-rouge hover:bg-red-700 text-white shadow-sm font-bold focus-visible:ring-red-500';
      case 'warning':
        return 'bg-orange hover:bg-orange-700 text-white shadow-sm font-bold focus-visible:ring-orange-500';
      case 'info':
        return 'bg-bleu hover:bg-blue-700 text-white shadow-sm font-bold focus-visible:ring-blue-500';
      default:
        return 'bg-navy hover:bg-navy-800 text-white shadow-sm font-bold focus-visible:ring-navy-500';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-navy/80" onClick={onCancel}></div>
      
      <div className="relative bg-surface rounded-lg shadow-2xl p-6 max-w-md w-full max-h-[90dvh] overflow-y-auto animate-scale-in">
        <div className="mb-6">
          <div className={`w-12 h-12 ${getIconBg()} rounded-full flex items-center justify-center mx-auto mb-4`}>
            {getIcon()}
          </div>
          <h3 className="text-lg font-bold text-navy text-center mb-2">{title}</h3>
          <p className="text-bleu text-center">{message}</p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 min-w-[110px] shrink-0 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-lg font-medium shadow-sm opacity-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`flex-1 min-w-[110px] shrink-0 px-4 py-2 rounded-lg font-medium opacity-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${getConfirmButtonStyle()}`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
