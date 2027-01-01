import { motion } from 'framer-motion';
import { Baby, GraduationCap, HeartPulse } from 'lucide-react';
import { Card } from '@/components/UI';
import { departments, type DepartmentId } from './sections';

type PortfolioSetupProps = {
  onComplete: (department: DepartmentId) => void;
};

const choices: { id: DepartmentId; icon: typeof Baby }[] = [
  { id: 'medicine', icon: HeartPulse },
  { id: 'pediatrics', icon: Baby },
];

export default function PortfolioSetup({ onComplete }: PortfolioSetupProps) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-2xl"
      >
        <Card padding="lg">
          <div className="text-center">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-primary-50 dark:bg-primary-900/20 flex items-center justify-center">
              <GraduationCap className="w-8 h-8 text-primary-600 dark:text-primary-400" />
            </div>
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">اختر القسم</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
              لكل قسم متطلباته، وبياناته محفوظة لوحدها.
            </p>
            <div className="flex gap-4 justify-center">
              {choices.map(({ id, icon: Icon }) => (
                <motion.button
                  key={id}
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => onComplete(id)}
                  className="flex-1 max-w-[220px] p-6 rounded-2xl border-2 border-light-border dark:border-dark-border hover:border-primary-400 dark:hover:border-primary-500 transition-all duration-200 bg-white dark:bg-dark-card"
                >
                  <Icon className="w-9 h-9 mx-auto mb-3 text-primary-600 dark:text-primary-400" />
                  <div className="text-lg font-bold text-gray-900 dark:text-white">{departments[id].ar}</div>
                </motion.button>
              ))}
            </div>
          </div>
        </Card>
      </motion.div>
    </div>
  );
}
