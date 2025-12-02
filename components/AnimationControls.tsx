import React from 'react';
import { Play, Pause, SkipForward, SkipBack, RotateCcw } from 'lucide-react';
import { useAppStore } from '../stores/appStore';

interface AnimationControlsProps {
    isPlaying: boolean;
    currentStep: number;
    totalSteps: number;
    onPlay: () => void;
    onPause: () => void;
    onStepForward: () => void;
    onStepBack: () => void;
    onReset: () => void;
    onSpeedChange?: (speed: number) => void;
}

const AnimationControls: React.FC<AnimationControlsProps> = ({
    isPlaying,
    currentStep,
    totalSteps,
    onPlay,
    onPause,
    onStepForward,
    onStepBack,
    onReset,
    onSpeedChange,
}) => {
    const { animationSpeed, setAnimationSpeed } = useAppStore();

    const handleSpeedChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const speed = parseFloat(e.target.value);
        setAnimationSpeed(speed);
        onSpeedChange?.(speed);
    };

    return (
        <div className="bg-white dark:bg-slate-800 rounded-lg p-4 shadow-md border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">Animation Controls</h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                    Step {currentStep + 1} of {totalSteps}
                </span>
            </div>

            {/* Progress bar */}
            <div className="mb-4">
                <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-2 overflow-hidden">
                    <div
                        className="bg-st-red-700 h-full transition-all duration-300 rounded-full"
                        style={{ width: `${totalSteps > 0 ? ((currentStep + 1) / totalSteps) * 100 : 0}%` }}
                    />
                </div>
            </div>

            {/* Control buttons */}
            <div className="flex items-center justify-center space-x-2 mb-4">
                <button
                    onClick={onReset}
                    className="btn-icon"
                    disabled={currentStep === 0}
                    title="Reset to start"
                >
                    <RotateCcw className="h-4 w-4" />
                </button>
                <button
                    onClick={onStepBack}
                    className="btn-icon"
                    disabled={currentStep === 0}
                    title="Previous step"
                >
                    <SkipBack className="h-4 w-4" />
                </button>
                <button
                    onClick={isPlaying ? onPause : onPlay}
                    className="btn-primary px-4 py-2"
                    disabled={currentStep === totalSteps - 1 && !isPlaying}
                    title={isPlaying ? 'Pause' : 'Play'}
                >
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                </button>
                <button
                    onClick={onStepForward}
                    className="btn-icon"
                    disabled={currentStep === totalSteps - 1}
                    title="Next step"
                >
                    <SkipForward className="h-4 w-4" />
                </button>
            </div>

            {/* Speed control */}
            <div className="space-y-2">
                <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>Animation Speed</span>
                    <span className="font-medium">{animationSpeed.toFixed(1)}x</span>
                </label>
                <input
                    type="range"
                    min="0.5"
                    max="3"
                    step="0.5"
                    value={animationSpeed}
                    onChange={handleSpeedChange}
                    className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-st-red-700"
                />
                <div className="flex justify-between text-xs text-slate-400 dark:text-slate-500">
                    <span>0.5x</span>
                    <span>1.5x</span>
                    <span>3x</span>
                </div>
            </div>
        </div>
    );
};

export default AnimationControls;
