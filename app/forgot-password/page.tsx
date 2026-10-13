import type { Metadata } from 'next';
import { AuthForm } from '@/components/AuthForm';
export const metadata:Metadata={title:'Mot de passe oublié — DEVISFLASH',description:'Recevez un lien sécurisé pour réinitialiser votre mot de passe DEVISFLASH.'};
export default function ForgotPasswordPage(){return <AuthForm mode="forgot"/>}
