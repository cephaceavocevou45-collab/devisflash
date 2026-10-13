import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
const variants=cva('inline-flex items-center justify-center gap-2 rounded-lg text-xs font-bold transition-all active:scale-[.98] disabled:pointer-events-none disabled:opacity-50',{variants:{variant:{default:'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700',outline:'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',secondary:'bg-slate-100 text-slate-700 hover:bg-slate-200',ghost:'text-slate-600 hover:bg-slate-100',destructive:'bg-rose-600 text-white hover:bg-rose-700'},size:{default:'h-10 px-4 py-2',sm:'h-8 px-3',lg:'h-12 px-5 text-sm',icon:'h-9 w-9'}},defaultVariants:{variant:'default',size:'default'}});
type Props=ButtonHTMLAttributes<HTMLButtonElement>&VariantProps<typeof variants>&{asChild?:boolean;children:ReactNode};
export function Button({className,variant,size,asChild=false,...props}:Props){const Comp=asChild?Slot:'button';return <Comp className={cn(variants({variant,size}),className)} {...props}/>;}
