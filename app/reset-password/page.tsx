import type { Metadata } from 'next';
import { AuthForm } from '@/components/AuthForm';
export const metadata:Metadata={title:'Nouveau mot de passe — DEVISFLASH',description:'Choisissez un nouveau mot de passe pour votre compte DEVISFLASH.'};
export default function ResetPasswordPage(){return <AuthForm mode="reset"/>}
