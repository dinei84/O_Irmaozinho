import { Check, Clock, Package, Truck, Home, XCircle } from 'lucide-react';
import type { Order } from '../../types';

/*
 * CODIGO DA LOJA — conversao MECANICA (OS_REFACTOR_002, item 4).
 */
export interface OrderTimelineProps {
    order: Order;
}

const OrderTimeline = ({ order }: OrderTimelineProps) => {
    const formatDate = (timestamp: unknown): string | null => {
        if (!timestamp) return null;

        const ts = timestamp as { toDate?: () => Date; seconds?: number };
        let date: Date;
        if (typeof ts?.toDate === 'function') {
            date = ts.toDate();
        } else if (ts?.seconds) {
            date = new Date(ts.seconds * 1000);
        } else {
            date = new Date(timestamp as string | number | Date);
        }
        
        return date.toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const timelineSteps = [
        {
            status: 'pending',
            label: 'Pedido Criado',
            icon: Package,
            completed: true,
            date: order.createdAt
        },
        {
            status: 'paid',
            label: 'Pagamento Aprovado',
            icon: Check,
            completed: ['paid', 'processing', 'shipped', 'delivered'].includes(order.orderStatus as string),
            date: order.payment?.approvedAt
        },
        {
            status: 'processing',
            label: 'Em Processamento',
            icon: Clock,
            completed: ['processing', 'shipped', 'delivered'].includes(order.orderStatus as string),
            date: null
        },
        {
            status: 'shipped',
            label: 'Enviado',
            icon: Truck,
            completed: ['shipped', 'delivered'].includes(order.orderStatus as string),
            date: order.shippedAt
        },
        {
            status: 'delivered',
            label: 'Entregue',
            icon: Home,
            completed: order.orderStatus === 'delivered',
            date: order.deliveredAt
        }
    ];

    if (order.orderStatus === 'cancelled') {
        return (
            <div className="flex items-center gap-4 p-4 bg-pessego/30 border border-primary/30 rounded-lg">
                <div className="p-2 bg-pessego/30 rounded-full">
                    <XCircle className="text-primary" size={24} />
                </div>
                <div>
                    <p className="font-semibold text-secondary">Pedido Cancelado</p>
                    {order.cancelledAt && (
                        <p className="text-sm text-text-secondary">{formatDate(order.cancelledAt)}</p>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            {timelineSteps.map((step, index) => {
                const Icon = step.icon;
                const isLast = index === timelineSteps.length - 1;
                const isCurrent = order.orderStatus === step.status;

                return (
                    <div key={step.status} className="relative">
                        <div className="flex items-start gap-4">
                            <div className="relative flex flex-col items-center">
                                <div className={`p-2 rounded-full ${
                                    step.completed
                                        ? 'bg-areia'
                                        : isCurrent
                                        ? 'bg-pessego/30'
                                        : 'bg-areia'
                                }`}>
                                    <Icon className={
                                        step.completed
                                            ? 'text-primary'
                                            : isCurrent
                                            ? 'text-dourado'
                                            : 'text-text-secondary'
                                    } size={20} />
                                </div>
                                {!isLast && (
                                    <div className={`w-0.5 h-12 mt-2 ${
                                        step.completed ? 'bg-primary/30' : 'bg-borda'
                                    }`} />
                                )}
                            </div>

                            <div className="flex-1 pb-8">
                                <p className={`font-semibold ${
                                    step.completed
                                        ? 'text-secondary'
                                        : isCurrent
                                        ? 'text-dourado'
                                        : 'text-text-secondary'
                                }`}>
                                    {step.label}
                                </p>
                                {step.date && (
                                    <p className="text-sm text-text-secondary mt-1">
                                        {formatDate(step.date)}
                                    </p>
                                )}
                                {isCurrent && !step.completed && (
                                    <p className="text-xs text-dourado mt-1">Em andamento</p>
                                )}
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

export default OrderTimeline;
