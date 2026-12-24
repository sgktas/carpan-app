import {useState} from 'react';
import {useAccount,useSignMessage} from 'wagmi';
import {api} from '../api';
import {t} from '../i18n';
import {useAuth} from './useAuth';

/** Links the browser's wallet to the signed-in account with a free message. Runs only when the reader presses for it. */
export function useWalletLink(){
  const {refresh}=useAuth(),{address,chainId}=useAccount(),{signMessageAsync}=useSignMessage();
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[linked,setLinked]=useState(false);
  async function link():Promise<boolean>{
    if(!address||busy)return false;setBusy(true);setError('');setLinked(false);
    try{const {nonce,message}=await api.walletNonce();const signature=await signMessageAsync({message});await api.verifyWallet(address,signature,message,nonce,chainId);await refresh();setLinked(true);return true;}
    catch(caught){setError(caught instanceof Error?caught.message:t('Cüzdan bu hesaba bağlanamadı.'));return false;}finally{setBusy(false);}
  }
  return {address,busy,error,setError,linked,link};
}
