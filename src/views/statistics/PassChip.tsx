import React, { useMemo } from 'react';
import { GradingBoardType, GradingPassChip } from '../../types';
import { buildPassChipTooltip, getGradeChipStyle } from './passFormatting';

interface PassChipProps {
  pass: GradingPassChip;
  board: GradingBoardType;
  onSelect: (passId: number) => void;
}

export const PassChip: React.FC<PassChipProps> = React.memo(({ pass, board, onSelect }) => {
  const style = useMemo(
    () => getGradeChipStyle(pass.grade, pass.score, board),
    [pass.grade, pass.score, board]
  );
  const tooltip = useMemo(() => buildPassChipTooltip(pass, board), [pass, board]);
  const rules = (pass.flight_rules || '').toUpperCase();
  const isSpecialRules =
    board === 'lso'
      ? rules.includes('CASE III') || rules.includes('CASE II') || rules.includes('IFR')
      : rules === 'IFR';
  const isValid = pass.is_valid ?? true;

  return (
    <button
      type="button"
      onClick={() => onSelect(pass.id)}
      title={tooltip}
      className={`relative group cursor-pointer transition-transform hover:scale-110 active:scale-95 duration-150 inline-flex items-center justify-center select-none ${
        isValid ? '' : 'opacity-60 grayscale-[0.3]'
      }`}
    >
      <div
        className={`relative flex items-center justify-center rounded-lg shadow-sm border w-9 h-9 p-0.5 text-center ${
          style.bgClass
        } ${isValid ? '' : 'ring-2 ring-red-500'}`}
      >
        <span
          className={`text-[10px] font-mono font-black tracking-tighter leading-none select-none ${
            isValid ? '' : 'line-through'
          } ${style.textClass}`}
        >
          {style.label}
        </span>
      </div>

      {!isValid && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-full h-0.5 bg-red-400 rotate-45 transform" />
        </div>
      )}

      {isSpecialRules && (
        <div
          className="absolute -bottom-[3px] -right-[3px] w-[14px] h-[14px] bg-indigo-950 border border-indigo-500 rounded-full flex items-center justify-center shadow-md z-20"
          title={board === 'lso' ? pass.flight_rules || 'CASE II / III' : 'IFR / Instrument Flight Rules'}
        >
          <span className="text-[8px] font-black text-indigo-300 leading-none">
            {board === 'lso' ? 'C' : 'I'}
          </span>
        </div>
      )}
    </button>
  );
});

PassChip.displayName = 'PassChip';
